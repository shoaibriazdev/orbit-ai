# Pretrained models

Live data from the Hugging Face API, read 2026-12-19. 67 models. Raw data: [hf-models.json](research/2026-12-19/hf-models.json).

"Weights" is the total of all weight files in the repository; one variant can be smaller. No large model was downloaded. This PC has no NVIDIA GPU and little free memory, so image and video generation must be hosted. None of these models was benchmarked here except where the status file says so.

## Marketing copy / captions (text)

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [openai/gpt-oss-20b](https://huggingface.co/openai/gpt-oss-20b) | apache-2.0 | Yes | 20.91B | 41.27 GB | - | 5,307,766 | 2025-08-26 | Hosted (Groq free quota) | Fallback text model |
| [openai/gpt-oss-120b](https://huggingface.co/openai/gpt-oss-120b) | apache-2.0 | Yes | 116.83B | 195.74 GB | - | 1,693,465 | 2025-08-26 | Hosted (Groq free quota) | Default text model through Groq |
| [Qwen/Qwen3-8B](https://huggingface.co/Qwen/Qwen3-8B) | apache-2.0 | Yes | 8.19B | 16.38 GB | - | 5,206,068 | 2025-07-26 | GPU or hosted | Reviewed |
| [Qwen/Qwen3-4B](https://huggingface.co/Qwen/Qwen3-4B) | apache-2.0 | Yes | 4.02B | 8.04 GB | - | 3,189,663 | 2025-07-26 | Local through Ollama, slow on CPU | Suggested local model when RAM is free |
| [google/gemma-3-4b-it](https://huggingface.co/google/gemma-3-4b-it) | gemma | Read terms first | 4.30B | 8.6 GB | - | 885,238 | 2025-03-21 | GPU or hosted | Reviewed |
| [meta-llama/Llama-3.2-3B-Instruct](https://huggingface.co/meta-llama/Llama-3.2-3B-Instruct) | llama3.2 | Read terms first | 3.21B | 12.85 GB | - | 564,073 | 2024-10-24 | GPU or hosted | Reviewed |
| [mistralai/Mistral-7B-Instruct-v0.3](https://huggingface.co/mistralai/Mistral-7B-Instruct-v0.3) | apache-2.0 | Yes | 7.25B | 28.99 GB | - | 1,469,328 | 2025-12-03 | GPU or hosted | Reviewed |
| [microsoft/Phi-4-mini-instruct](https://huggingface.co/microsoft/Phi-4-mini-instruct) | mit | Yes | 3.84B | 7.67 GB | - | 308,149 | 2025-12-10 | GPU or hosted | Reviewed |

## Image generation

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [black-forest-labs/FLUX.1-schnell](https://huggingface.co/black-forest-labs/FLUX.1-schnell) | apache-2.0 | Yes | 11.89B | 57.84 GB | - | 282,616 | 2026-11-19 | Hosted | Optional through Cloudflare or Together |
| [black-forest-labs/FLUX.1-dev](https://huggingface.co/black-forest-labs/FLUX.1-dev) | flux-1-dev-non-commercial-license | No | 11.90B | 57.88 GB | - | 290,796 | 2026-11-19 | GPU or hosted | Rejected: non-commercial |
| [Tongyi-MAI/Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) | apache-2.0 | Yes | 6.15B | 32.83 GB | - | 841,878 | 2026-01-30 | Hosted (Pollinations balance) | Default Pollinations image model |
| [Qwen/Qwen-Image](https://huggingface.co/Qwen/Qwen-Image) | apache-2.0 | Yes | 20.43B | 57.7 GB | - | 387,533 | 2025-08-18 | GPU or hosted | Reviewed |
| [stabilityai/stable-diffusion-xl-base-1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0) | openrail++ | Read terms first | 2.57B | 49.95 GB | - | 4,782,796 | 2023-10-30 | GPU or hosted | Reviewed |
| [stabilityai/stable-diffusion-3.5-medium](https://huggingface.co/stabilityai/stable-diffusion-3.5-medium) | stabilityai-ai-community | Read terms first | 2.47B | 48.85 GB | - | 125,083 | 2026-12-10 | GPU or hosted | Reviewed |
| [stabilityai/sdxl-turbo](https://huggingface.co/stabilityai/sdxl-turbo) | sai-nc-community | No | 2.57B | 42.46 GB | - | 499,382 | 2024-07-10 | GPU or hosted | Rejected: non-commercial |

## Video (t2v / i2v)

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [Wan-AI/Wan2.2-TI2V-5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B) | apache-2.0 | Yes | - | 34.18 GB | - | 21,538 | 2025-08-07 | GPU or hosted | Reviewed |
| [Wan-AI/Wan2.1-T2V-1.3B](https://huggingface.co/Wan-AI/Wan2.1-T2V-1.3B) | apache-2.0 | Yes | 1.42B | 17.55 GB | - | 107,852 | 2025-03-01 | GPU or hosted | Reviewed |
| [zai-org/CogVideoX-2b](https://huggingface.co/zai-org/CogVideoX-2b) | apache-2.0 | Yes | 1.69B | 13.77 GB | - | 12,414 | 2024-11-23 | GPU or hosted | Reviewed |
| [zai-org/CogVideoX-5b-I2V](https://huggingface.co/zai-org/CogVideoX-5b-I2V) | other | Read terms first | 5.63B | 21.64 GB | - | 5,370 | 2024-11-23 | GPU or hosted | Reviewed |
| [Lightricks/LTX-Video](https://huggingface.co/Lightricks/LTX-Video) | other | Read terms first | 1.92B | 253.81 GB | - | 3,264,850 | 2025-07-16 | GPU or hosted | Reviewed |
| [tencent/HunyuanVideo](https://huggingface.co/tencent/HunyuanVideo) | tencent-hunyuan-community | Read terms first | - | 39.81 GB | - | 7,948 | 2025-03-06 | GPU or hosted | Reviewed |
| [meituan-longcat/LongCat-Video](https://huggingface.co/meituan-longcat/LongCat-Video) | mit | Yes | - | 83.29 GB | - | 8,680 | 2025-10-29 | GPU or hosted | Reviewed |

## Voice / TTS

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | apache-2.0 | Yes | - | 0.36 GB | - | 13,821,354 | 2025-04-10 | This PC (CPU) | English voice, next milestone |
| [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) | apache-2.0 | Yes | - | 1.45 GB | - | 1,142,697 | 2025-02-08 | This PC (CPU) | ONNX build, next milestone |
| [coqui/XTTS-v2](https://huggingface.co/coqui/XTTS-v2) | coqui-public-model-license | No | - | 2.09 GB | - | 4,422,801 | 2023-12-11 | CPU possible | Rejected: non-commercial |
| [ResembleAI/chatterbox](https://huggingface.co/ResembleAI/chatterbox) | mit | Yes | - | 13.86 GB | - | 4,322,909 | 2026-06-10 | CPU possible | Reviewed |
| [facebook/mms-tts-urd-script_arabic](https://huggingface.co/facebook/mms-tts-urd-script_arabic) | cc-by-nc-4.0 | No | 0.04B | 0.29 GB | - | 4,447 | 2023-09-01 | CPU possible | Rejected: non-commercial |
| [facebook/mms-tts-eng](https://huggingface.co/facebook/mms-tts-eng) | cc-by-nc-4.0 | No | 0.04B | 0.29 GB | - | 54,428 | 2023-09-06 | CPU possible | Rejected: non-commercial |
| [SWivid/F5-TTS](https://huggingface.co/SWivid/F5-TTS) | cc-by-nc-4.0 | No | - | 6.74 GB | - | 1,053,106 | 2025-03-21 | CPU possible | Rejected: non-commercial |
| [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) | mit | Yes | - | 12.42 GB | - | 0 | 2026-12-18 | CPU possible | Reviewed |
| [ai4bharat/indic-parler-tts](https://huggingface.co/ai4bharat/indic-parler-tts) | apache-2.0 | Yes | 0.94B | 3.75 GB | Yes | 237,610 | 2026-10-06 | GPU preferred | Urdu voice candidate |

## Speech recognition (Urdu + English)

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [openai/whisper-large-v3](https://huggingface.co/openai/whisper-large-v3) | apache-2.0 | Yes | 1.54B | 18.52 GB | Yes | 3,119,985 | 2024-08-12 | CPU possible | Reviewed |
| [openai/whisper-large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo) | mit | Yes | 0.81B | 1.62 GB | Yes | 4,426,345 | 2024-10-04 | Hosted (Groq) or GPU | Better Urdu transcription with a key |
| [openai/whisper-small](https://huggingface.co/openai/whisper-small) | apache-2.0 | Yes | 0.24B | 1.93 GB | Yes | 5,575,109 | 2024-02-29 | CPU possible | Reviewed |
| [Systran/faster-whisper-small](https://huggingface.co/Systran/faster-whisper-small) | mit | Yes | - | 0.48 GB | Yes | 10,512,281 | 2023-11-23 | This PC (CPU, int8) | Subtitles in Urdu and English |
| [Systran/faster-whisper-large-v3](https://huggingface.co/Systran/faster-whisper-large-v3) | mit | Yes | - | 3.09 GB | Yes | 1,981,239 | 2023-11-23 | CPU possible | Reviewed |
| [facebook/mms-1b-all](https://huggingface.co/facebook/mms-1b-all) | cc-by-nc-4.0 | No | 0.96B | 29.18 GB | - | 301,342 | 2023-06-15 | CPU possible | Rejected: non-commercial |

## Sentiment / comment classification

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [cardiffnlp/twitter-xlm-roberta-base-sentiment](https://huggingface.co/cardiffnlp/twitter-xlm-roberta-base-sentiment) | not stated | Unclear: do not use yet | - | 1.11 GB | - | 309,219 | 2023-07-19 | CPU possible | Reviewed |
| [cardiffnlp/twitter-roberta-base-sentiment-latest](https://huggingface.co/cardiffnlp/twitter-roberta-base-sentiment-latest) | cc-by-4.0 | Yes | - | 0.5 GB | - | 1,918,537 | 2025-08-04 | CPU possible | Reviewed |
| [MoritzLaurer/mDeBERTa-v3-base-mnli-xnli](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli) | mit | Yes | 0.28B | 2.57 GB | Yes | 229,274 | 2024-01-08 | This PC (CPU) | Planned comment classification |
| [MoritzLaurer/deberta-v3-base-zeroshot-v2.0](https://huggingface.co/MoritzLaurer/deberta-v3-base-zeroshot-v2.0) | mit | Yes | 0.18B | 1.11 GB | - | 36,563 | 2024-04-11 | CPU possible | Reviewed |
| [facebook/bart-large-mnli](https://huggingface.co/facebook/bart-large-mnli) | mit | Yes | 0.41B | 3.26 GB | - | 2,372,232 | 2023-09-05 | CPU possible | Reviewed |

## Moderation

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [unitary/toxic-bert](https://huggingface.co/unitary/toxic-bert) | apache-2.0 | Yes | 0.11B | 0.88 GB | - | 111,671 | 2024-03-13 | CPU possible | Reviewed |
| [unitary/unbiased-toxic-roberta](https://huggingface.co/unitary/unbiased-toxic-roberta) | apache-2.0 | Yes | - | 0.5 GB | - | 67,469 | 2023-08-18 | CPU possible | Reviewed |
| [meta-llama/Llama-Guard-3-8B](https://huggingface.co/meta-llama/Llama-Guard-3-8B) | llama3.1 | Read terms first | 8.03B | 32.12 GB | - | 62,986 | 2024-10-11 | GPU or hosted | Reviewed |
| [Falconsai/nsfw_image_detection](https://huggingface.co/Falconsai/nsfw_image_detection) | apache-2.0 | Yes | 0.09B | 1.46 GB | - | 1,287,664 | 2026-09-07 | CPU possible | Reviewed |
| [openai/gpt-oss-safeguard-20b](https://huggingface.co/openai/gpt-oss-safeguard-20b) | apache-2.0 | Yes | 20.91B | 13.76 GB | - | 55,082 | 2026-01-14 | GPU or hosted | Reviewed |

## Background removal

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [briaai/RMBG-1.4](https://huggingface.co/briaai/RMBG-1.4) | bria-rmbg-1.4 | No | 0.04B | 0.84 GB | - | 201,343 | 2026-11-16 | CPU possible | Rejected: non-commercial |
| [briaai/RMBG-2.0](https://huggingface.co/briaai/RMBG-2.0) | bria-rmbg-2.0 | No | 0.22B | 5.36 GB | - | 276,947 | 2026-11-16 | CPU possible | Rejected: non-commercial |
| [ZhengPeng7/BiRefNet](https://huggingface.co/ZhengPeng7/BiRefNet) | mit | Yes | 0.22B | 0.44 GB | - | 739,760 | 2026-12-19 | GPU preferred | Better cut-outs on a GPU server |
| [BritishWerewolf/U-2-Netp](https://huggingface.co/BritishWerewolf/U-2-Netp) | apache-2.0 | Yes | - | - | - | 5,324 | 2025-03-07 | This PC (CPU, about 5 MB) | Background removal |

## Image enhancement / upscale

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [ai-forever/Real-ESRGAN](https://huggingface.co/ai-forever/Real-ESRGAN) | not stated | Unclear: do not use yet | - | 0.2 GB | - | 0 | 2022-09-25 | CPU possible | Reviewed |
| [caidas/swin2SR-classical-sr-x2-64](https://huggingface.co/caidas/swin2SR-classical-sr-x2-64) | apache-2.0 | Yes | 0.01B | 0.1 GB | - | 12,863 | 2024-03-27 | CPU possible | Reviewed |
| [stabilityai/stable-diffusion-x4-upscaler](https://huggingface.co/stabilityai/stable-diffusion-x4-upscaler) | openrail++ | Read terms first | 0.47B | 17.49 GB | - | 5,920 | 2023-07-05 | CPU possible | Reviewed |

## Object / scene detection

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [facebook/detr-resnet-50](https://huggingface.co/facebook/detr-resnet-50) | apache-2.0 | Yes | 0.04B | 0.33 GB | - | 150,307 | 2024-04-10 | CPU possible | Reviewed |
| [Ultralytics/YOLO11](https://huggingface.co/Ultralytics/YOLO11) | agpl-3.0 | Read terms first | - | 0.73 GB | - | 49,577 | 2026-06-26 | CPU possible | Reviewed |
| [IDEA-Research/grounding-dino-tiny](https://huggingface.co/IDEA-Research/grounding-dino-tiny) | apache-2.0 | Yes | 0.17B | 1.38 GB | - | 618,500 | 2024-05-12 | CPU possible | Reviewed |
| [google/siglip-base-patch16-224](https://huggingface.co/google/siglip-base-patch16-224) | apache-2.0 | Yes | 0.20B | 1.63 GB | - | 767,056 | 2024-09-26 | CPU possible | Reviewed |

## News summarization

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [facebook/bart-large-cnn](https://huggingface.co/facebook/bart-large-cnn) | mit | Yes | 0.41B | 3.25 GB | - | 1,017,272 | 2024-02-13 | CPU possible | Reviewed |
| [csebuetnlp/mT5_multilingual_XLSum](https://huggingface.co/csebuetnlp/mT5_multilingual_XLSum) | not stated | Unclear: do not use yet | - | 2.33 GB | Yes | 127,414 | 2022-08-13 | CPU possible | Reviewed |
| [google/pegasus-xsum](https://huggingface.co/google/pegasus-xsum) | not stated | Unclear: do not use yet | - | 2.28 GB | - | 87,892 | 2023-01-24 | CPU possible | Reviewed |

## Semantic search / embeddings

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [BAAI/bge-m3](https://huggingface.co/BAAI/bge-m3) | mit | Yes | - | 2.27 GB | - | 32,193,313 | 2024-07-03 | CPU possible | Reviewed |
| [intfloat/multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) | mit | Yes | 0.12B | 2.24 GB | Yes | 10,603,059 | 2026-04-02 | This PC (CPU) | Planned company memory search |
| [sentence-transformers/all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) | apache-2.0 | Yes | 0.02B | 0.79 GB | - | 143,863,993 | 2026-06-01 | CPU possible | Reviewed |
| [sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) | apache-2.0 | Yes | 0.12B | 4.12 GB | Yes | 23,273,195 | 2026-01-28 | CPU possible | Reviewed |
| [Alibaba-NLP/gte-multilingual-base](https://huggingface.co/Alibaba-NLP/gte-multilingual-base) | apache-2.0 | Yes | 0.31B | 0.61 GB | Yes | 16,035,418 | 2026-11-21 | CPU possible | Reviewed |

## OCR

| Model | Licence | Commercial use | Parameters | Weights | Urdu listed | Downloads (30 days) | Updated | Runs on | Decision |
|---|---|---|---|---|---|---|---|---|---|
| [microsoft/trocr-base-printed](https://huggingface.co/microsoft/trocr-base-printed) | not stated | Unclear: do not use yet | 0.33B | 2.67 GB | - | 246,489 | 2024-05-27 | CPU possible | Reviewed |

