# Qwen3-TTS sidecar protocol v4

The desktop app loads one Base transformer and a 12 Hz decoder on the
first local generation request. Each batch uses one speaker. The process
can serve another batch for the same model and backend, including a
different speaker. Combat playback reads previously generated WAV files.

## Handshake

Run `qwen3-tts-sidecar --probe` to read the JSON inventory. Check
`engine == "qwen3-tts-sidecar"`, `protocolVersion == 4`, the requested
variant and its available devices. The host rejects mismatched binaries.
The sidecar rejects incompatible jobs and unknown source modes before
allocating weights. Updating the sidecar does not change the catalog schema
or the Q3SP version.

## Optional session protocol 1

A probe can advertise `sessionProtocol: 1`. Run
`qwen3-tts-sidecar --session --backend vulkan` (or `cpu`). Read the usual
`hello` with `session_protocol: 1`, then send one UTF-8 JSON line at a time.

```json
{
  "type": "run",
  "request_id": "1",
  "job_path": "C:/jobs/1.json",
  "model_sha256": "c6ed09d25e6ce06d5804233fcce3f0c62661cc12ab5549bc25edf3d61f0dd4f8"
}
```

Request IDs are increasing positive decimal strings. Each run references
a normal v4 job. The first run loads the two files and verifies the full
lowercase SHA-256 of the transformer. The worker pins both files on
Windows. Subsequent runs require the same paths and digest. The host also
checks the executable, installation receipt, file metadata and backend.

All responses to a run carry its `request_id`. Read through exactly one
`batch` event, including for `partial`, before sending another job.
The host retains the child for 60 seconds from completion, sends
`{"type":"shutdown"}` or closes stdin on release, and waits for exit.
The idle deadline never applies to an active request. Switching models,
changing backend, updating files and cancellation invalidate reuse.
The host never automatically replays a request after starting the write.
Legacy v4 binaries without this capability keep using one process per job.

## Batch

Run `qwen3-tts-sidecar --job <job.json> --backend <cpu|vulkan>`. The job
is UTF-8 JSON. The requested backend must be available.

```json
{
  "protocol_version": 4,
  "transformer_path": "C:/models/qwen3-tts-0.6b-q8_0.gguf",
  "tokenizer_path": "C:/models/qwen3-tts-tokenizer-f16.gguf",
  "source": {
    "mode": "profile_new",
    "reference_wav_path": "C:/voices/reference.wav",
    "save_q3sp_path": "C:/voices/speaker.q3sp"
  },
  "items": [
    {
      "id": "asset-1",
      "text": "Hello",
      "output_path": "C:/output/asset-1.wav",
      "language_id": 2050
    }
  ]
}
```

The only other source is
`{"mode":"profile_existing","existing_q3sp_path":"C:/voices/speaker.q3sp"}`.
The sidecar checks Q3SP v2 integrity, the embedding dimension and the
transformer SHA-256 before reuse. A profile from another model fails the
batch. Both presets and voice clones use these two modes.

Items accept `temperature` (0.9), `top_k` (50), and `repetition_penalty`
(1.05). For reproducible diagnostics, `seed` accepts a nonnegative signed
32-bit integer. The optional seed initializes the sampler once per item.
Subsequent attempts continue its random stream. Production leaves it unset.
Temperature zero uses greedy decoding.

## Length and validation

Each complete frame produces 1,920 samples at 24 kHz. The default accepted
duration is 0.15 to 30 seconds, adjustable with `min_duration_sec` and
`max_duration_sec`. Unless an item specifies `max_audio_tokens`, the frame
budget uses 2 seconds plus 1 second per letter, digit or ideograph, limited by
`max_duration_sec` at 12.5 frames per second.

A generation that fills its budget without an end token is discarded before
waveform decoding. After three unsuccessful attempts the item fails and
the next item can still run. Successful audio must pass validation before
the sidecar writes a staging WAV and atomically replaces the requested output.

## Results

Standard output contains one JSON object per line. Diagnostics go to stderr.

- `hello` reports `protocol_version`, `engine`, `source_commit`, `backend`
  and `device`. An invalid job can produce `fatal` before the handshake.
- `stage` reports `start` and `done` for `load_model`, `fingerprint` and
  `source`. Each completed stage includes `elapsed_ms`. Loading and
  hashing overlap. The fingerprint completion also reports
  `load_and_hash_ms` for their combined wall time. Only the first run
  performs these stages. Session runs can report `synthesis` progress
  with a frame count every 16 frames.
- `item` identifies the item by `id`. A `start` is followed by `ok` with
  `output_path`, `duration_sec`, `sample_rate` and `elapsed_ms`, or by
  `error` with the error message.
- `batch` reports `completed`, `failed` and a status of `ok` or `partial`.
  For one-shot jobs, exit codes are 0 for success, 2 for item failures and 1 for fatal errors.

See the [regression tools](../scripts/voice/) and
[native build instructions](../src-tauri/native/qwen3-tts/README.md).
