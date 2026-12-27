# Voice model manifest

Release builds may override the default 0.6B signed manifest with two environment variables:

- `VOICE_MODEL_MANIFEST_URL`: absolute HTTPS URL of a signed manifest.
- `VOICE_MODEL_MANIFEST_PUBLIC_KEY`: standard Base64 encoding of the raw
  32-byte Ed25519 verifying key.

When either variable is absent, all builds use the signed manifest embedded
from `docs/voice-model-manifest.json` and
`docs/voice-model-manifest.public-key`. It pins revision
`11f12ba6add0fc708be86c51b384a76489fe2608` of
`badlogicgames/qwen3-tts-0.6b-q8_0-gguf`, including the exact file sizes and
SHA-256 values. Setting both variables overrides this embedded default.

The optional 1.7B Base model has an independent pinned release in
[its signed manifest](voice-model-1.7b-manifest.json). The corresponding
verification key is in `voice-model-1.7b-manifest.public-key`. This specific
revision was signed with a one-time Ed25519 key. No private key was saved.
A new embedded revision requires a reviewed key and signature. For a
release endpoint, supply both `VOICE_MODEL_17B_MANIFEST_URL` and
`VOICE_MODEL_17B_MANIFEST_PUBLIC_KEY`. The host checks the version prefix
and required filenames for the selected size after verifying the signature.

The 1.7B model comes from [khimaros Q8_0](https://huggingface.co/khimaros/Qwen3-TTS-12Hz-1.7B-Base-GGUF/tree/d7b1ba934a8898f9c62083dbcd9314eb4bf87b4e).
The main GGUF is 2,458,857,152 bytes. Both releases use the same decoder
(341,157,120 bytes). A locally available decoder is copied and verified
in the new installation. Removing either release leaves the other intact.

Transfers resume in a directory keyed by the signed manifest digest.
After size, SHA-256 and structural checks, the installer writes a receipt
and swaps the staged directory into place. Local imports check GGUF
structures and record their own hashes without claiming official origin.
The catalog keeps the two installations and current choice separately.
Adding a model does not select it.

The downloader keeps Hugging Face as the canonical source and derives an
equivalent `hf-mirror.com` URL only for Hugging Face file URLs. The selected
source is controlled by the voice model setting: automatic mode prefers the
mirror for `zh-CN` and Hugging Face elsewhere, with the other source used as a
fallback. ModelScope's original safetensors checkpoints are not compatible
with the GGUF sidecar and are not used by this release path.

The endpoint returns an envelope with this shape:

```json
{
  "manifest": {
    "modelVersion": "qwen3-tts-0.6b-2026-01",
    "minAppVersion": "0.1.9",
    "files": [
      {
        "name": "qwen3-tts-0.6b-q8_0.gguf",
        "url": "https://models.example.invalid/qwen3-tts-0.6b-q8_0.gguf",
        "sizeBytes": 1,
        "sha256": "0000000000000000000000000000000000000000000000000000000000000000"
      },
      {
        "name": "qwen3-tts-tokenizer-f16.gguf",
        "url": "https://models.example.invalid/qwen3-tts-tokenizer-f16.gguf",
        "sizeBytes": 1,
        "sha256": "0000000000000000000000000000000000000000000000000000000000000000"
      }
    ]
  },
  "signature": "BASE64_ED25519_SIGNATURE"
}
```

The signature covers the compact UTF-8 JSON serialization of the `manifest`
object in field order: `modelVersion`, `minAppVersion`, `files`; each file uses
`name`, `url`, `sizeBytes`, `sha256`. The application rejects unsigned data,
non-HTTPS URLs, duplicate or path-like names, unexpected sizes, and SHA-256
mismatches. Installation finishes by atomically writing `install.json`; model
status and generation revalidate every receipt file.

Model weights are not bundled with the installer. Keep the Apache-2.0 model
notice and the vendored Qwen/GGML notices with every public distribution.
