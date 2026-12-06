"""Write the voiceover: one mp3 per line in lines.py, into video/vo.
Needs edge-tts (pip install edge-tts)."""
import asyncio, pathlib, subprocess
import edge_tts
from lines import LINES, VOICE, RATE

HERE = pathlib.Path(__file__).parent


async def main():
    (HERE / 'vo').mkdir(exist_ok=True)
    for key, (text, _) in LINES.items():
        raw = HERE / 'vo' / f'{key}.raw.mp3'
        await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(raw))
        # ----- Trim the ends and shorten the long pause after each sentence.
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(raw), '-af',
                        'silenceremove=start_periods=1:start_threshold=-40dB:'
                        'stop_periods=-1:stop_duration=0.3:stop_silence=0.28:'
                        'stop_threshold=-40dB',
                        str(HERE / 'vo' / f'{key}.mp3')], check=True)
        raw.unlink()
    print(len(LINES), 'lines')

asyncio.run(main())
