"""Build the offline HTML and GitHub Pages entry from the same sources."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parent
src = root/'src'

if __name__=='__main__':
    if '--refresh' in sys.argv:
        if not (root/'refresh_local.py').exists():
            sys.exit('The optional local calibration dataset is unavailable. Run build.py without --refresh.')
        from refresh_local import assets
        assets()
    def read(name):
        return (src/name).read_text(encoding='utf8')
    html=read('studio.html').replace('/*styles*/',read('style.css')+'\n'+read('studio-extra.css'))
    html=html.replace('/*bundle*/','\n'.join([
        '/*! '+read('Lucide-LICENSE.txt')+' */',
        'const ICONS='+read('icons.json')+';',
        'const DATA='+read('data.json').replace('</','<\\/')+';',
        *[read(x+'.js') for x in ('engine','gcode','path-estimate','paths','slices','relief','export','ui','mask','curve','tone','merge','stage','project','regions','smart','repair','taper','detail','detail-ui','drafts','app')]
    ]))
    (root/'docs').mkdir(exist_ok=True)
    for target in (root/'NineGrid Studio.html',root/'docs/index.html'):
        target.write_text(html,encoding='utf8',newline='\n')
        print(target,target.stat().st_size)
