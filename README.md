# ラストフォー

4人で戦う、一人称視点のブラウザ3Dバトルロイヤル。PC・スマホ・iPad対応。足りない人数はCPUが入ります。遊ぶ人のログインは不要です。

- 遊ぶ: `index.html` を開くだけ(これ1枚で動きます)
- 直す: `src/` を編集して `npm install` → `npm run build`
- 確かめる: `npm test`(CPU同士で試合を最後まで回します)
- 武器やCPUの強さの調整: `src/defs.js`

オンライン対戦は部屋主のブラウザが試合を進めます。相手探しだけ PeerJS の無料サーバーを使います。

使用ライブラリ: three.js (MIT), PeerJS (MIT)
