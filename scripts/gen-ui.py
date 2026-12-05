import re,json,pathlib
root=pathlib.Path(__file__).resolve().parent.parent
css=open(root/'ui/base.css').read()+open(root/'ui/extra.css').read()
js=open(root/'ui/topiclib.js').read()+open(root/'ui/client.js').read()
html=f'''<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Zerdeli · Кабинет Гагарина 93</title><style>{css}</style></head><body><div class="top"><div class="logo">Zerdeli <b>·</b> Гагарина 93</div><div class="who" id="who"></div></div><div id="app"><div class="wrap"><p class="muted">Загрузка…</p></div></div><div class="toast" id="toast"></div><script>{js.replace("</script","<\\/script")}</script></body></html>'''
(root/'src/lib/ui.ts').write_text('// Сгенерировано scripts/gen-ui.py из ui/client.js и ui/extra.css — не править руками\nexport const HTML = '+json.dumps(html,ensure_ascii=False)+';\n')
print(len(html))
