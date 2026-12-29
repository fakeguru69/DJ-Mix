# Voice model

`vocals.fp16.onnx` and `accompaniment.fp16.onnx` are Deezer's Spleeter "2 stems" model
(code and model published under the MIT licence, https://github.com/deezer/spleeter),
as converted to ONNX by the sherpa-onnx project:
https://github.com/k2-fsa/sherpa-onnx/releases/tag/source-separation-models

The app uses them on the phone to find where a song has singing or rapping. No audio leaves the phone.
