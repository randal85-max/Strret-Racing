import pathlib,subprocess,base64,zlib,textwrap
root=pathlib.Path(__file__).parent
subprocess.run([str(root/'node_modules/.bin/esbuild'),'src/main.js','--bundle','--minify','--format=iife','--target=es2020','--legal-comments=inline','--outfile=dist/game.js'],cwd=root,check=True)
js=(root/'dist/game.js').read_text(encoding='utf-8').replace('</script','<\\/script')
html=(root/'src/template.html').read_text(encoding='utf-8').replace('/*GAME*/',js)
(root/'dist/index.html').write_text(html,encoding='utf-8')
blob=base64.b85encode(zlib.compress(html.encode('utf-8'),9)).decode('ascii')
lines='\n'.join(blob[i:i+120] for i in range(0,len(blob),120))
py=(root/'src/launcher.py').read_text(encoding='utf-8').replace('@@BLOB@@',lines)
(root/'dist/street_racing_legends.py').write_text(py,encoding='utf-8')
print('html',len(html),'py',len(py))
