# MarketMind 浜ゆ帴鏂囨。

鐗堟湰锛歏3.0  
鏇存柊鏃堕棿锛?026-06-20  
鐢ㄩ€旓細鍚庣画寮€鍙戞帴鎵嬨€佽仈璋冩帓闅溿€侀樁娈靛鐩?
## 1. 椤圭洰瀹氫綅

MarketMind 鏄竴涓€滃競鍦虹粨鏋勫垎鏋愬钩鍙扳€濓紝鏍稿績涓嶆槸棰勬祴浠锋牸锛岃€屾槸瑙ｉ噴甯傚満琛屼负銆?
鍏虫敞鐨勯棶棰橈細
- 璋佸湪璧氶挶
- 璋佸湪浜忔崯
- 璋佸湪鎵垮帇
- 璋佸嵆灏嗚杩鍔?
褰撳墠椤圭洰宸茶繘鍏モ€滅湡瀹炴暟鎹┍鍔ㄢ€濋樁娈碉紝鍘熷垯涓婁笉鍐嶄娇鐢?mock / demo / fallback 琛屾儏鍐掑厖鐪熷疄鏁版嵁銆?
## 2. 褰撳墠瀹屾垚鎯呭喌

### 2.1 鍓嶇

宸插畬鎴愶細
- `apps/web` 鍩虹椤甸潰妗嗘灦
- 椤堕儴瀵艰埅銆佷晶杈规爮銆佷富宸ヤ綔鍖恒€佸彸渚ф礊瀵熸爮
- 瀹炴椂 K 绾垮崱鐗囧熀纭€甯冨眬
- 浜ゆ槗瀵瑰垏鎹細BTCUSDT / ETHUSDT / SOLUSDT
- 鍛ㄦ湡鍒囨崲锛?m / 15m / 1h / 4h / 1d
- 瀹炴椂杩炴帴鐘舵€佸睍绀?- `/analysis` 鍒嗘瀽椤?- `/trade` 妯℃嫙浜ゆ槗椤?- 椤甸潰鐗堟湰鍙锋爣璇嗭紝渚夸簬璇嗗埆鏋勫缓鐗堟湰

### 2.2 鍚庣

宸插叿澶囷細
- FastAPI 鏈嶅姟
- Binance Client
- Binance Stream Runner
- Realtime Hub
- 甯傚満銆佸垎鏋愩€佸洖娴嬨€佹ā鎷熶氦鏄撶浉鍏宠矾鐢卞熀纭€

### 2.3 鏂囨。

宸插缓绔?`DOC/` 鐩綍锛屽苟闆嗕腑缁存姢锛?- 椤圭洰绠＄悊鏂囨。
- 椤圭洰浜ゆ帴鏂囨。
- 寮€鍙戞楠よ鏄?
## 3. 褰撳墠鐪熷疄鏁版嵁鏂规

### 3.1 鏁版嵁鍘熷垯

鍞竴鏁版嵁婧愶細
- Binance REST
- Binance WebSocket

绂佹缁х画寮曞叆锛?- 鏈湴闅忔満鏁版嵁
- mock 鏁版嵁
- demo 鏁版嵁
- sample 鏁版嵁
- fallback 琛屾儏

### 3.2 褰撳墠閾捐矾

鍓嶇閾捐矾鏄細
1. 娴忚鍣ㄨ姹傛湰鍦板墠绔?2. 鍓嶇鍚屾簮杞彂鍒板悗绔?3. 鍚庣鍐嶈姹?Binance
4. 鍓嶇灞曠ず鐪熷疄鏁版嵁

杩欐牱鍋氱殑鐩殑锛?- 闄嶄綆娴忚鍣ㄧ洿杩炲閮ㄥ煙鍚嶇殑涓嶇ǔ瀹氭€?- 淇濇寔鏁版嵁婧愮粺涓€
- 渚夸簬鍚庣画缂撳瓨銆侀噸璇曞拰鏃ュ織鎺掓煡

## 4. 椤甸潰鐘舵€?
### 4.1 `/analysis`

瀹氫綅锛?- 甯傚満鍒嗘瀽涓婚〉闈?- 灞曠ず K 绾裤€佸競鍦虹粨鏋勩€丄gent銆佹憳瑕佷俊鎭?
褰撳墠鐘舵€侊細
- 鍙闂?- K 绾垮浘宸叉帴鍏ョ湡瀹?Binance 鏁版嵁
- 瀛樺湪浜ゆ槗鏍囪鍜屾寔浠撶嚎灞曠ず
- 杩橀渶缁х画浼樺寲鏍峰紡缁熶竴鎬у拰浜や簰缁嗚妭

### 4.2 `/trade`

瀹氫綅锛?- Binance 椋庢牸鐨勬ā鎷熶氦鏄撶粓绔?- 鍖呭惈 K 绾裤€佷笅鍗曘€佹寔浠撱€佸鎵樸€佹垚浜ゃ€佸競鍦虹粨鏋勬娊灞?
宸插疄鐜帮細
- 涔板叆 / 鍗栧嚭妯℃嫙鍗?- 鐜拌揣涓嬪崟闈㈡澘
- 褰撳墠鎸佷粨灞曠ず
- 褰撳墠濮旀墭 / 鍘嗗彶鎴愪氦灞曠ず
- 浜ゆ槗鍙嶉鎻愮ず
- 鈥滄ā鎷熶氦鏄擄紝涓嶆秹鍙婄湡瀹炶祫閲戔€濇彁绀?
### 4.3 `/paper`

褰撳墠鐘舵€侊細
- 宸茶烦杞埌 `/trade`
- 浣滀负鏃у叆鍙ｄ繚鐣欙紝浣嗕笉鍐嶄綔涓轰富瑕佸伐浣滈〉

## 5. 鍏抽敭浠ｇ爜浣嶇疆

### 5.1 鍓嶇

- `apps/web/src/app/analysis/page.tsx`
- `apps/web/src/app/trade/page.tsx`
- `apps/web/src/components/realtime-kline-chart.tsx`
- `apps/web/src/components/trade-terminal.tsx`
- `apps/web/src/components/paper-workbench.tsx`
- `apps/web/src/app/globals.css`

### 5.2 鍚庣

- `apps/api/src/marketmind_api/main.py`
- `apps/api/src/marketmind_api/core/config.py`
- `apps/api/src/marketmind_api/services/binance.py`
- `apps/api/src/marketmind_api/services/binance_stream.py`
- `apps/api/src/marketmind_api/services/realtime_hub.py`
- `apps/api/src/marketmind_api/routes/realtime.py`
- `apps/api/src/marketmind_api/routes/binance.py`

### 5.3 鍓嶇浠ｇ悊

- `apps/web/src/app/api/binance/klines/route.ts`

## 6. 宸查獙璇佺粨鏋?
鏈€杩戝凡纭锛?- `apps/web` 鍙瀯寤?- `/analysis` 鍙闂?- `/trade` 鍙闂?- 鍓嶇 dev 鏈嶅姟鍙噸鏂板惎鍔?
鏈€杩戦亣鍒扮殑鍏稿瀷鎶ラ敊锛?- `__webpack_modules__[moduleId] is not a function`
- `Cannot find module './331.js'`
- React Client Manifest 缂烘ā鍧?
澶勭悊鏂瑰紡锛?- 鍋滄 `node`
- 鍒犻櫎 `apps/web/.next`
- 閲嶆柊鍚姩鍓嶇

## 7. K 绾垮浘褰撳墠鐘舵€?
宸插仛锛?- 鐪熷疄 Binance K 绾垮姞杞?- 瀹炴椂鏇存柊
- 榧犳爣鎮诞鎻愮ず
- 浠锋牸杞?/ 鏃堕棿杞?/ 鎴愪氦閲?- 鎸佷粨浠锋牸绾?- 浜ゆ槗鏍囪鍩虹鏄剧ず

浠嶉渶缁х画浼樺寲锛?- 璁㈠崟鏍囪瑕佹洿鍍?Binance / TradingView
- 鏍囪瑕佹寜鎴愪氦鏃堕棿 + 鎴愪氦浠锋牸瀹氫綅
- 缂╂斁銆佹嫋鍔ㄣ€佸垏鍛ㄦ湡鍚庝綅缃绋冲畾
- 瓒呭嚭鍙鍖虹殑鏍囪涓嶈寮鸿鏄剧ず
- 澶氭爣璁伴噸鍙犳椂鐨勮仛鍚堟牱寮忕户缁紭鍖?
## 8. 妯℃嫙浜ゆ槗褰撳墠鐘舵€?
宸插叿澶囷細
- 寮€澶?- 寮€绌?- 骞充粨
- 姝㈢泩
- 姝㈡崯
- 铏氭嫙浣欓榛樿 10000 USDT
- 绾搁潰璐︽埛銆佹寔浠撱€佽鍗曘€佹垚浜よ褰?
鍚庣画寤鸿缁х画琛ュ己锛?- 浜ゆ槗琛ㄥ崟鏍￠獙
- 鎴愪氦鍚庡弽棣堟洿鏄庣‘
- 鎸佷粨鎿嶄綔鍏ュ彛鏇磋创杩戜氦鏄撴墍
- 浜ゆ槗鐞嗙敱銆丄gent 蹇収銆佸競鍦虹粨鏋勬姤鍛婄殑灞曠ず鑱斿姩

## 9. 鏈湴鍚姩鏂瑰紡

### 9.1 鍓嶇

```bash
cd apps/web
npm run dev
```

### 9.2 鍚庣

```bash
cd apps/api
uvicorn marketmind_api.main:app --host 127.0.0.1 --port 8000 --app-dir src
```

### 9.3 鍒濆鍖栧缓璁?
```bash
python -m marketmind_api.scripts.setup_local
python -m marketmind_api.scripts.setup_local --bootstrap-latest
python -m marketmind_api.scripts.setup_local --start-time 2026-06-01T00:00:00+00:00 --end-time 2026-06-19T00:00:00+00:00
```

## 10. 鎺ユ墜浼樺厛绾?
### P0
- 绋冲畾 `/analysis` 鍜?`/trade`
- 缁х画淇 K 绾夸氦鏄撴爣璁扮殑瑙嗚浣嶇疆
- 淇濊瘉鍓嶇 dev 妯″紡涓嶅啀棰戠箒瑙﹀彂缂撳瓨閿欒

### P1
- 瀹屽杽 Binance 椋庢牸浜ゆ槗缁堢甯冨眬
- 瀹屽杽妯℃嫙鐩樿鍗曞尯銆佹寔浠撳尯銆佹垚浜ゅ尯
- 缁熶竴鍒嗘瀽椤靛拰浜ゆ槗椤佃瑙夎瑷€

### P2
- 娣卞寲 Agent 闈㈡澘
- 浼樺寲甯傚満缁撴瀯鎽樿灞曠ず
- 琛ュ叏鍥炴祴椤垫潈鐩婃洸绾夸笌绛栫暐鑱斿姩

### P3
- 鎬ц兘浼樺寲
- tooltip / 鍥捐〃浜や簰缁嗗寲
- 鎺ュ彛缂撳瓨涓庢棩蹇楀寮?
## 11. 鎺ユ墜寤鸿

鍚庣画鎺ㄨ繘寤鸿鎸夎繖涓『搴忥細
1. 鍏堢‘璁ゅ墠绔ǔ瀹氳繍琛?2. 鍐嶇‘璁?Binance 鐪熷疄鏁版嵁閾捐矾
3. 鍐嶅仛 K 绾夸氦浜掑拰璁㈠崟鏍囪
4. 鍐嶅仛妯℃嫙浜ゆ槗瀹屾暣闂幆
5. 鏈€鍚庣粺涓€鍒嗘瀽椤点€佷氦鏄撻〉銆佸洖娴嬮〉鐨勭粨鏋勪笌瑙嗚

## 12. 缁撹

褰撳墠椤圭洰宸茬粡鍏峰锛?- 鐪熷疄 Binance 鏁版嵁鎺ュ叆鍩虹
- 鍙繍琛岀殑鍒嗘瀽椤?- 鍙繍琛岀殑妯℃嫙浜ゆ槗椤?- 鎸佺画杩唬 K 绾垮拰璁㈠崟鏍囪鐨勫熀纭€鑳藉姏

鍚庣画鎺ユ墜鏃讹紝浼樺厛鍏虫敞锛?- 鍓嶇 dev 缂撳瓨绋冲畾鎬?- K 绾夸氦浜掍綋楠?- 妯℃嫙浜ゆ槗闂幆
- 椤甸潰瑙嗚缁熶竴

- 2026-06-21: frontend build fixed; realtime-kline-chart.tsx and trade-terminal.tsx now compile, and npm run build passes.
