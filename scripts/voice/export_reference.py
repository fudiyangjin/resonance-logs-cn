"""Export CPU float32 fixtures from a local Qwen3-TTS-12Hz Base snapshot."""

import argparse
import hashlib
import json
import os
from importlib.metadata import version
from pathlib import Path

# This tool only reads an already downloaded snapshot. Keep the application
# and the GGUF regression runner independent of Python, PyTorch and HF.
os.environ["HF_HUB_OFFLINE"] = "1"

VARIANTS = {
    "0.6B": ("0b6", 1024, "5d83992436eae1d760afd27aff78a71d676296fc"),
    "1.7B": ("1b7", 2048, "fd4b254389122332181a7c3db7f27e918eec64e3"),
}
TEXTS = {
    "zh": "请注意，技能已经就绪。",
    "en": "We're ready! Let's go.",
    "ja": "準備ができました。",
    "mixed": "第12波，HP 50%！あと3秒。",
    "unicode": "Cafe\u0301\t  Straße 2026\nΩμέγα",
}
TOLERANCES = {
    "speaker": {"min_cosine": 0.9999, "max_relative_rms": 0.015},
    "prompt": {"min_cosine": 0.9999, "max_relative_rms": 0.015},
    "talker": {"min_cosine": 0.998, "max_relative_rms": 0.06},
    "predictor": {"min_cosine": 0.998, "max_relative_rms": 0.06},
    "decoder": {"min_cosine": 0.998, "max_relative_rms": 0.06},
}


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def prepare_audio(source, target):
    import numpy as np
    import soundfile as sf
    from scipy.signal import resample_poly

    samples, rate = sf.read(source, dtype="float32", always_2d=True)
    samples = samples.mean(axis=1)
    if rate != 24000:
        samples = resample_poly(samples, 24000, rate)
    if not (24000 <= len(samples) <= 30 * 24000 and np.isfinite(samples).all() and samples.any()):
        raise ValueError("Expected a non-silent reference of 1-30 seconds")
    sf.write(target, samples, 24000, subtype="PCM_16")
    # Use the quantized samples on both sides of the comparison.
    return sf.read(target, dtype="float32")[0]


def export_decoder(tokenizer, audio, save):
    # Repeat a real, fixed sequence so every length shares the same prefix.
    # Each reference must be decoded independently to exercise chunk tails.
    encoded = tokenizer.encode(audio, sr=24000).audio_codes[0]
    codes = encoded.repeat((301 + len(encoded) - 1) // len(encoded), 1)[:301]
    save("decoder.i32", codes, (301, 16))
    for frames in (1, 2, 10, 72, 73, 300, 301):
        waveforms, rate = tokenizer.decode([{"audio_codes": codes[:frames]}])
        if rate != 24000:
            raise ValueError(f"Unexpected sampling rate {rate}")
        save(f"decoded-{frames}.f32", waveforms[0], (frames * 1920,))


def export_talker(model, ids, speaker, save):
    import torch

    width = speaker.numel()
    predictor = []
    projection = []

    def capture_projection(_module, args, output):
        if width != 1024:
            projection.append((args[0][0].clone(), output[0].clone()))

    def capture_predictor(_module, _args, output):
        predictor.append(output.logits[0, -1].clone())

    def capture_talker(_module, _args, kwargs, output):
        if output.generation_step == 0:
            save("prefill.f32", kwargs["inputs_embeds"][0], (10, width))
            save("trailing.f32", output.trailing_text_hidden[0], (ids.size(1) - 8, width))
            save("pad.f32", output.tts_pad_embed[0, 0], (width,))
            save("hidden.f32", output.past_hidden[0, -1], (width,))
            save("prefill_logits.f32", output.logits[0, -1], (3072,))
        elif output.generation_step == 1:
            save("step_logits.f32", output.logits[0, -1], (3072,))

    # Capture unprocessed logits before token suppression and sampling.
    # Two official forward calls produce prefill and exactly one codec frame.
    with (
        model.talker.register_forward_hook(capture_talker, with_kwargs=True),
        model.talker.code_predictor.register_forward_hook(capture_predictor),
        model.talker.code_predictor.small_to_mtp_projection.register_forward_hook(capture_projection),
    ):
        codes, _ = model.generate(
            input_ids=[ids],
            languages=["Chinese"],
            non_streaming_mode=False,
            voice_clone_prompt={
                "ref_code": [None],
                "ref_spk_embedding": [speaker],
                "x_vector_only_mode": [True],
                "icl_mode": [False],
            },
            max_new_tokens=2,
            do_sample=False,
            subtalker_dosample=False,
        )
    save("frame.i32", codes[0][0], (16,))
    save("predictor.f32", torch.stack(predictor), (15, 2048))
    if width != 1024:
        # One two-row prefill, then fourteen single-row predictor steps.
        if len(projection) != 15 or projection[0][0].size(0) != 2:
            raise ValueError("Unexpected MTP projection sequence")
        save("mtp_input.f32", torch.cat([x for x, _ in projection]), (16, width))
        save("mtp_output.f32", torch.cat([y for _, y in projection]), (16, 1024))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-size", type=str.upper, choices=VARIANTS, default="0.6B")
    parser.add_argument("--model", required=True, type=Path, help="Official local model directory")
    parser.add_argument("--reference", required=True, type=Path, help="Reference WAV")
    parser.add_argument("--out", required=True, type=Path, help="Empty output directory")
    args = parser.parse_args()
    if args.out.exists() and any(args.out.iterdir()):
        parser.error("Use a new or empty directory to avoid mixing reference sets")
    config = json.loads((args.model / "config.json").read_text("utf-8"))
    size_id, width, revision = VARIANTS[args.model_size]
    model_name = f"Qwen/Qwen3-TTS-12Hz-{args.model_size}-Base"
    talker = config["talker_config"]
    if (
        config["tts_model_size"] != size_id
        or config["tts_model_type"] != "base"
        or config["tokenizer_type"] != "qwen3_tts_tokenizer_12hz"
        or config["speaker_encoder_config"]["enc_dim"] != width
        or talker["hidden_size"] != width
        or talker["code_predictor_config"]["hidden_size"] != 1024
    ):
        parser.error(f"Expected {model_name}")

    import numpy as np
    import torch
    from qwen_tts import Qwen3TTSModel

    files = {}

    def save(filename, values, shape):
        if isinstance(values, torch.Tensor):
            values = values.detach().cpu().numpy()
        if values.shape != shape or not values.size or not np.isfinite(values).all():
            raise ValueError(f"{filename}: invalid values or shape {values.shape}, expected {shape}")
        dtype = "<f4" if filename.endswith(".f32") else "<i4"
        if filename.endswith(".i32") and (values.min() < 0 or values.max() >= 2048):
            raise ValueError(f"{filename}: invalid codec value")
        target = args.out / filename
        values.astype(dtype).tofile(target)
        files[filename] = {"shape": shape, "dtype": dtype, "sha256": sha256(target)}
        print(filename, shape, flush=True)

    args.out.mkdir(parents=True, exist_ok=True)
    wav = args.out / "reference.wav"
    audio = prepare_audio(args.reference, wav)
    files[wav.name] = {"shape": [len(audio)], "dtype": "pcm16", "sha256": sha256(wav)}
    torch.manual_seed(0)
    wrapper = Qwen3TTSModel.from_pretrained(
        str(args.model.resolve()), device_map="cpu", dtype=torch.float32,
        attn_implementation="eager", local_files_only=True,
    )
    model = wrapper.model.eval()
    with torch.inference_mode():
        tokens = {}
        for key, text in TEXTS.items():
            ids = wrapper._tokenize_texts([wrapper._build_assistant_text(text)])[0]
            tokens[key] = ids
            save(f"{key}.ids", ids[0], (ids.size(1),))
        speaker = model.extract_speaker_embedding(audio=audio, sr=24000)
        save("speaker.f32", speaker, (width,))
        export_talker(model, tokens["zh"], speaker, save)
        export_decoder(model.speech_tokenizer, audio, save)

    manifest = {
        "version": 1,
        "model": model_name,
        "revision": revision,
        "inference": {
            "device": "cpu", "dtype": "float32", "attention": "eager",
            "language": "Chinese", "x_vector_only_mode": True, "non_streaming_mode": False,
            "max_new_tokens": 2, "do_sample": False, "subtalker_dosample": False, "seed": 0,
        },
        "weights": {
            name: sha256(args.model / name)
            for name in ("model.safetensors", "speech_tokenizer/model.safetensors")
        },
        "packages": {name: version(name) for name in ("qwen-tts", "torch", "transformers")},
        "texts": TEXTS,
        "tolerances": TOLERANCES,
        "files": files,
    }
    (args.out / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
    )


if __name__ == "__main__":
    main()
