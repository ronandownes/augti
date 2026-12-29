"""Generate just the missing Augti clips with the original four Piper voices."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import wave

from piper_tts import PiperVoice, SynthesisConfig

# Public Piper catalogue voices. Only models and their JSON configuration are fetched.
MODELS = {
    'ingute': ('lt_LT', '31bdf1df5339e7da0e0f8c8e847e0f9e720bb732c0ffc7fb3d81970844b441d8'),
    'reginute1': ('lt_LT', '0417c4ef351686ec0b0e7bf63426aefc72faea4a7693cfcb2f01ea8f6ee986ee'),
    'alan': ('en_GB', '149984ff0aedb53d9d5a0051f5ce5d0532bca5237d7a8f16ec624d4d98904dd1'),
    'jenny_dioco': ('en_GB', '62ba183a504cfcd8816ec1b50ee856ed318ccc9dd22fd0bedd7d839c95dfa20e'),
}

def load_voice(name):
    locale, expected = MODELS[name]
    folder = Path(os.environ.get('PIPER_MODELS', Path.home()/'.cache/augti-piper'))
    folder.mkdir(parents=True, exist_ok=True)
    model = folder / f'{locale}-{name}-medium.onnx'
    config = model.with_suffix('.onnx.json')
    paths = [f'https://huggingface.co/rhasspy/piper-voices/resolve/main/{locale[:2]}/{locale}/{name}/medium/']
    if locale == 'lt_LT':
        repo = 'ingute' if name == 'ingute' else 'reginute'
        paths.insert(0, f'https://github.com/RobertasTa/{repo}/releases/download/v1.0.0/')
    for file in (model,config):
        def valid():
            if not file.exists():
                return False
            if file == model:
                return hashlib.sha256(file.read_bytes()).hexdigest() == expected
            try:
                return json.loads(file.read_text())['audio']['sample_rate'] == 22050
            except (ValueError, KeyError, TypeError):
                return False
        if not valid():
            for base in paths:
                result = subprocess.run(['curl','-fsSL','--retry','2','--max-time','150',
                    base+file.name+('?download=true' if 'huggingface.co' in base else ''),'-o',str(file)])
                if result.returncode == 0 and valid():
                    break
            else:
                raise RuntimeError('Cannot obtain a verified '+file.name)
    if locale == 'lt_LT':
        # The release configs predate the built-in Lithuanian stress dictionary.
        cfg = json.loads(config.read_text())
        cfg['phoneme_type'] = 'lithuanian'
        cfg['inference']['length_scale'] = 1.15 if name == 'ingute' else 1.30
        config.write_text(json.dumps(cfg,ensure_ascii=False))
    return PiperVoice.load(str(model),config_path=str(config))

def render(jobs):
    with tempfile.TemporaryDirectory() as temp:
        wav = str(Path(temp)/'line.wav')
        for name,(locale,_) in MODELS.items():
            items = [j for j in jobs if j['voice']==name]
            if not items:
                continue
            print('Piper',name,len(items),'clips',flush=True)
            voice=load_voice(name)
            settings=SynthesisConfig(normalize_audio=locale!='lt_LT',sentence_silence=0.20)
            for item in items:
                with wave.open(wav,'wb') as out:
                    voice.synthesize_wav(item['text'],out,settings)
                with wave.open(wav,'rb') as src:
                    if src.getnframes() < src.getframerate() // 10:
                        raise ValueError('No speech for '+item['file'])
                subprocess.run(['ffmpeg','-v','error','-y','-i',wav,'-af',
                    'loudnorm=I=-19:TP=-2:LRA=9,adelay=120:all=1,apad=pad_dur=0.14',
                    '-ar','24000','-ac','1','-b:a','64k',item['file']],check=True)
                subprocess.run(['ffmpeg','-v','error','-xerror','-i',item['file'],'-f','null','-'],check=True)
            del voice

if __name__ == '__main__':
    render(json.load(sys.stdin))
