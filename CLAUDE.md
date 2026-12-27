# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 專案概述

「星墨命理」：塔羅（三張牌陣）、梅花易數、紫微斗數的解讀 PWA，以及四柱八字（判斷由程式算、白話用規則寫，按了才叫 AI）。React 19 + Vite + TypeScript，部署於 Firebase Hosting（https://mingli-yuxuan.web.app/ ，專案 qimen-app-487007、site `mingli-yuxuan`，base path `/`）。程式全在 `src/mingli/`，舊的奇門 AI 大師已移除，`#/qimen` 與其他未知網址一律導回首頁 `#/`。

## 常用指令

```bash
npm run dev:mingli   # 開發伺服器，固定 port 5180（--strictPort）
npm run build        # tsc -b && vite build（型別檢查失敗會中斷 build）
npm run lint         # ESLint
npm run test:unit    # vitest：排盤／牌序對答案、AI 檢查、gemini-proxy 後端
npm run test:ui      # Playwright 命理畫面測試（playwright.mingli.config.ts，一律 headless）
npm test             # 上面兩者
npm run bazi-sample   # 八字抽樣 29,220 張盤：沒有空白、強弱分布在規則檔 ±0.5 個百分點內（不在平常測試裡）
npm run test:mutation   # 故意改錯測試：node tests/mutation.mjs [組別]，例如 ai、tarot、meihua、ziwei、bazi、ui
npm run deploy       # 確認 HEAD 已推到 main 且 GitHub Actions 全套測試通過 → 帶正式代理網址 build → firebase hosting deploy（本機不跑測試）
```

`tests/oracle/` 與 `*.fixtures*.json` 是對答案的答案檔，不可為了讓測試過而改動。

## 架構

- 路由：`src/mingli/ui/route.ts` 的 hash 路由，頁面在 `MingliApp.tsx`。主選單四格：今天 `/`、問一件事 `/ask`、命盤 `/me`、紀錄 `/records`。其他頁：`/tarot`、`/meihua`、`/daily`、`/combo`（問事）、`/birth` 填生日、`/bazi`、`/ziwei`、`/astro`（命盤，頁內切換是 `ui/ChartTabs.tsx`）、`/horoscope`、`/privacy`、`/terms`；`/accuracy` 是紀錄頁的「對答案」。沒填過生日時命盤頁直接顯示填生日。
- 新介面共用樣式在 `ui/v3.css`（頁面最外層加 `ml-v`），首頁沿用自己的 `home.css`。頁面大圖的檔名集中在 `ui/images.ts`，換圖改那裡（「問一件事」的塔羅牌例外，跟著使用者選的牌面）。版面寬度：手機、平板直放（820，左右留白 48、選單在上方）、1100 以上照電腦版。首頁以外最小字 15px、可點處 44px，`e2e/mingli/ui-v3.spec.ts` 四種寬度都量。
- 排盤引擎都是純函式：`tarot/engine.ts`（同一牌序編號洗出同一副牌）、`meihua/engine.ts`、`ziwei/engine.ts`（包 iztro，流派設定寫死）。
- 八字：`bazi/engine.ts`（lunar-javascript，流派常數寫在檔頭：換年立春、換月以節比到分鐘、23:00 換日 `setSect(1)`、起運分鐘折算、歲數虛歲；不做真太陽時、夏令時間，節氣時刻是台灣時間）。畫面 `bazi/BaziPage.tsx`（新介面，文昌、月老的大圖在 `ui/images.ts`）。測試網址 `#/bazi?d=1990-05-15&t=08:30&g=女`（t 也可填 0～12 時辰或 unknown，不寫儲存）。答案檔 `tests/oracle/bazi_answers.json` 由 `bazi_oracle.py`（sxtwl＋ephem，不用 lunar-javascript）產生。
- 八字判斷（全部純函式、不叫 AI）：`bazi/judge.ts`（強弱、格局、喜忌、調候、把握度，每個理由帶規則編號 S／P／Y／T）、`bazi/flow.ts`（大運流年對喜忌的影響，L 開頭）、`bazi/tiaohou.ts`（調候表 120 格，測試鎖內容）、`bazi/plain.ts`＋`bazi/words.ts`（組成白話）。說話的分寸：強弱把握低一律寫「兩種看法」，格局、喜忌一律標「參考」，成敗與運勢用溫和的說法（沒拿古籍命例驗過）。預期輸出 `bazi/__tests__/bazi.expected.json` 是我們自己的試算程式產的、不是古籍答案，不可為了讓測試過而改；其中 7 張跟規則文字不一致，以規則為準，列在 `judge.test.ts`。
- 生辰：八字、紫微、本命星盤共用 `storage/birth.ts` 的一份（IndexedDB key `ml-person`）；欄位 null＝還沒問過、`'unknown'`＝使用者不知道，填生日頁 `ui/BirthPage.tsx`（日期、時間、性別都填好才出現四柱預覽，放在表單最後面，只有 `#/bazi` 與 `#/birth` 有，由 `BirthGate` 的 `preview` 決定；國曆／農曆切換用 `ui/lunarDate.ts`，存檔一律國曆，答案檔 `tests/oracle/lunar_answers.json` 由 `lunar_oracle.py` 產生，不用 lunar-javascript），各命盤頁用 `storage/useBirth.ts` 讀。舊版 `ml-birth`、`ml-natal` 讀得到就合併、原樣保留；兩份生日不同時請使用者選，另一份留著可換回。「清除」三個 key 一起刪，紫微的追問、八字的 AI 解讀也一起清。
- 問題：首頁輸入後存在 `ui/session.ts`；也可在 `/ask`（塔羅、梅花共同入口）輸入；塔羅、梅花頁可用 `ui/QuestionBar.tsx` 在抽牌／起卦前修改。沒有問題不能開始，範例問題只當 placeholder。紫微問題可空。
- 不叫 AI 的白話：紫微 `ziwei/ui/plain.ts`（一句話、工作、感情、這十年、今年…，每段附依據，測試用 `chartProblems` 核對 30 張盤）、梅花 `meihua/plain.ts`（64 卦、體用不寫「剋」、爻辭白話取自知識卡）、星盤 `astro/short.ts`。
- 星盤圖的行星符號是自己畫的線條（`astro/wheel.ts` 的 `PLANET_PATH`，16 見方），不用字型；太近的推開到至少隔 `MIN_GAP` 度，這兩個數字要一起看。
- 塔羅、梅花結果頁共用 `ui/ResultParts.tsx`；紀錄頁 `ui/RecordsPage.tsx` 含對答案，畫面寫「看不出來」、存的值仍是 `unsure`。
- 樣式：色碼只准寫在 `styles/tokens.css`，class 一律 `ml-` 開頭（`__tests__/static.test.ts` 會檢查）。

## AI 解讀

- 前端 `src/mingli/ai.ts`：組盤面事實（不含生日、姓名）→ POST 到 `VITE_GEMINI_PROXY_URL` → 收回後再驗一次（tone 一致、每段 basis 非空、牌名／卦名／星名都在盤上）。沒設網址、逾時 70 秒（`AI_TIMEOUT_MS`）、非 200 或檢查沒過，一律退回程式範本並維持「範例解讀」那行。
- `advice`（可以這樣做，選填）：解讀多一句馬上能做的小事，前後端跟其他文字一起檢查；沒有這欄（後端還沒更新）前端整列不顯示。
- 時間上限（三個數字要一起看，`handler.test.js` 會核對大小）：後端叫 AI 含重寫合計 55 秒（`handler.js` 的 `AI_BUDGET_MS`，剩不到 15 秒就不重寫）＜ 函式 60 秒（部署指令 `--timeout`）＜ 前端 70 秒。等超過 20 秒畫面多一句「還在寫」（`AiLoading`）。
- 回答長度：上限 `MAX_TOKENS`（3000，模型回答前的思考也算在內），提示詞規則 5 限制每一種文字的字數與總字數。寫到被截斷（`stopReason: 'max_tokens'`）時，重寫會多帶 `SHORTER_NOTE` 並把 `effort` 調成 `low`；日誌多記 `outputTokens`、`thinkingTokens`（只有數字），要調上限先看這兩個數字和 55 秒預算。
- 塔羅、梅花看解讀時自動呼叫；紫微按「AI 解讀這張盤」才呼叫。
- 後端 `functions/gemini-proxy/`（資料夾與函式名 `geminiProxy` 線上已部署，不要改名）：用 `@anthropic-ai/sdk` 呼叫 `claude-sonnet-5-5`（模型寫死），用 `output_config` 指定 JSON schema 結構化輸出（Sonnet 5.5 不支援 tool_choice 強制指定工具）；Origin 白名單（沒帶 Origin 也 403）、`AI_ENABLED` 緊急開關、`DAILY_LIMIT`（程式預設 200，正式設 60）每日上限（Firestore `usage/{台灣日期}`）。環境變數見 `functions/gemini-proxy/.env.example`；`ANTHROPIC_API_KEY` 正式由 Secret Manager 掛載，不寫進程式。日誌不記錄 question 與 facts。
- 成本紀錄：每次請求（含重叫、失敗）寫 Firestore `ai_calls` 與 `ai_cost_daily/{台灣日期}`，只存 token 數、項目、狀態，不存問題與盤面；寫入失敗不影響使用者。`firestore.rules` 全拒絕前端讀寫，只有後端（服務帳號）能碰。報表：`npm run ai-cost -- --month 2026-10`（需 gcloud 登入；單價在 `scripts/ai-cost-lib.mjs`，換模型或官方調價要更新）。
- 紫微請求帶 `focus`（natal/decadal/yearly/monthly/daily，選填），facts 只帶選中那一層。
- 八字（`kind: 'bazi'`）：前端 `bazi/aiFacts.ts` 組資料，只送判斷結果、月柱與日柱的十神、選中的大運與今年，**不送生日、時辰、性別、整組四柱干支、年柱與時柱十神**（送出去的仍可能推回接近的生日，頁面與隱私權頁要如實寫）；`facts.luck` 是畫面選中的那步，`facts.year` 一律用現在真的在走的那步算，`year.marks` 只有選中那步就是現在那步時才送；還沒起運或九步都走完的人，停在預設那步（第一步或最後一步）就不送 `luck`，點別步再點回來也一樣；`bazi/BaziAi.tsx` 先選主題（個性／工作／錢／感情／人際）再按按鈕。選卡跟其他三種不同：一張卡的條件要**全部**符合，標示、運十神可以同時有好幾個；把握低或沒時辰時不給強弱卡，只給「把握＝低」；超過 `MAX_BAZI_CARDS`（16）先砍十神「少」的卡。盤面核對是 `baziProblems`：十神柱位、日主、強弱（把握低時不可寫成肯定；`levelClaims` 切成小句，只抓明確下結論的：開頭到強弱之間只有主詞與填充詞、後面就收尾，有任何認不得的字一律放過；漏判時才在 `WORDS` 補詞，誤判時不要加例外、改成少認一點；認過的詞換成代號再比對，不可以寫「(詞|詞)*」，重複的字會卡死；這一類會猜錯，所以只讓後端重寫一次：重寫後只剩強弱問題就照樣給使用者，日誌記 `strength issues kept`，前端也不因為它丟掉解讀，見 `isSoftIssue`，顯示時用同一套檢查再看一次，說法不同就在解讀或那則回答上方加一行「以上面的排盤為準」（`strengthDiffers`）；`plain.ts` 會寫的強弱文字全部不可以被擋，測試直接跟它拿句子）、格局、大運流年干支。追問沒有換時間重排。後端還沒部署到認得 bazi 的版本時會回 400，頁面照常、只是沒有 AI 解讀。
- 八字解讀的保存（`storage/baziReading.ts`＋`bazi/useBaziReading.ts`）：成功的解讀與追問存 IndexedDB，key 是 `ml-bazi-ai:` 加生辰、主題、大運、流年、近況的雜湊（近況原文不存）；近況空白時先找空白那份，沒有才找最近一次。**只有按按鈕才叫 AI**，換主題、大運、分頁都不會重送；切走時請求不取消，寫好照存、回來接著等。失敗、婉拒、次數用完不存，離開時才回來的結果（成功的也是）連同問的當時的近況先放記憶體，回到頁面（停在剛才問的主題、大運與近況）顯示過一次再丟；在別頁改過的近況留著，按「改用新的近況」才換過去。顯示的那份有寫近況、現在空白時按鈕旁會提醒，重新解讀寫好後在同一個 transaction 換掉那一份。「重新解讀」成功才換掉舊的。刪除生日（`storage/wipe.ts` 的 `wipeSaved`）在同一個 transaction 裡刪掉生日、清掉八字與紫微所有生日的解讀和對話，並換一個記號 `ml-bazi-wiped`（分兩步刪的話，中間打開的分頁會把生日寫回來；空間滿了記號寫不進去時，退回只刪除、再補寫記號；連刪除都失敗就回 false，畫面留在原處說「這次沒刪成功，再按一次」），兩邊寫入時都在同一個 transaction 比對，別的分頁也不會把帶生日的 key 寫回去；追問只在存的 `at` 相同時才寫，用 `addFollowup` 接在資料庫現有的後面，清除是另一個動作（`clearFollowups`）。清除一律先等存好、刪完再更新畫面。存檔失敗的規則集中在兩個地方：`storage/threadBook.ts`（八字、紫微共用，一串對話＝存進去的＋還沒存進去的，畫面與送給 AI 的前後文都看它的 `list`，沒存進去的下一則一起補存；沒清成功就一則都不動，畫面說「這次沒清成功，再按一次」）；`storage/wipe.ts` 的 `erase`（讀得到卻刪不掉才算沒刪成功，連打開、讀取都失敗＝本來就沒存東西，算成功）。記號在第一次讀生辰時就先給，沒刪成功時這一頁的記號不換（換了會拿到別的分頁刪除之後的記號），拿不到記號（空間滿）的分頁什麼都不存，不可以改成沒有記號也能寫，否則刪掉的生日會被別的分頁寫回來。塔羅、梅花仍用 `ui/useAiReading.ts`。
- 紫微解讀（`ziwei/ui/useZiweiReading.ts`）：只有按按鈕、點建議問題才叫 AI；對話串裡已有同一題（同問題、同一層、同一段時間）就把「問」換成「重新解讀」，新的接在後面、舊的留著。存的時候用 `addEntry` 接在資料庫現有的後面，刪過生日或整串已在別的分頁清掉就不寫。近況只存雜湊（`ctx`，舊存檔沒有這欄照樣讀）。
- 知識卡：AI 只能依 `functions/gemini-proxy/cards/{tarot,meihua,ziwei,bazi}.txt` 的卡片寫（2026-11-27 起是 Boss 可直接改的文字檔：每張卡一段 `[卡號] 標題`、`條件：牌=愚者 正逆=正位`、`出處：`、`內容：`，條件用中文名稱，對照在 `cards-text.js` 的 `CONDITION_KEYS`；`parseCardsText` 讀成 `{ version, kind, cards: [{ id, title, source, when, text }] }`，格式寫錯丟錯並指出第幾行，測試紅燈）。`cards.js` 的 `loadCards()` 啟動時讀一次，`selectCards(kind, facts, focus, db)` 是純函式，依盤面選卡（塔羅：牌名＋正逆位；梅花：本／互／變卦卦辭、本卦動爻爻辭、體用關係、體卦與用卦的八卦；紫微：盤上的主輔星、十二宮位、本命與運限各層出現的四化、非本命時加該層運限卡），不重複、順序同卡片檔；一張都選不到回 500 `No cards`。選到的卡以 `<cards>`（`id｜title｜text`）送進 prompt，要求每段 `cards` 至少一張且只能用這些 id。
- 盤面核對（`functions/gemini-proxy/consistency.js` 的 `chartProblems(kind, facts, text)`，純函式，前端 `ai.ts` 直接 import 同一份）：名稱都在盤上、但位置寫錯的句子。塔羅「過去／現在／接下來＋牌名」；梅花「本／互／變卦＋卦名」「體卦／用卦＋八卦（＋五行）」「體用生剋只能是整體或三段走勢出現過的」；紫微「X宮在Y宮」「Y宮為X宮」「某宮有哪些星」「某星落在某宮」「某星化祿權科忌」。只抓寫法明確的句型，運限層（流年、大限…）只核命宮地支。後端 `checkReading`、`checkFollowup` 最後一個參數帶 facts 才核對，不過回 problem `chart`、重叫一次，重叫時用 `retryNote` 把哪裡不合、盤上是什麼接在訊息後面；日誌只記類別（`chartIssues` 的 `type`，例如十神、強弱、格局、大運），`message` 含回答與盤面、不可寫日誌；前端 `textAllowed` 不過就退範本。驗收：`src/mingli/__tests__/chartCheck.test.ts`（60 份真 AI 解讀存檔 `chartCheck.fixtures.json` 不誤報、10 份改錯盤面全抓到）；八字另有問工作的常見寫法，在 `bazi.test.js`，改核對句型時正確句、錯誤句都要補。
- 知識卡驗證：後端 `validateReading` 擋掉引用不在清單的 id、cards 為空或缺欄位，通過後每段附 `cards: [{id,title,source}]`；前端 `validateAiReading` 再查 cards 結構，並補越界檢查：梅花文字只能提動爻那一爻（初／二～五／上爻、第N爻，「六爻」「動爻」「爻辭」不算），塔羅「牌名＋正位／逆位」方向要和抽到的一致。畫面每段依據下方有「知識卡：id title」小字（`ml-ai-cards`）。
- 真 AI 實測：`AI_EVAL_URL=<線上代理網址> npm run ai-eval`（`AI_EVAL_SUITE=basic|repeat|safety|followup` 選組，沒設跑 basic＋repeat，safety、followup 要指定；程式在 `scripts/ai-eval.eval.ts`，設定 `vitest.eval.config.ts`，不在 `npm test` 裡）。basic：三種術數各 20 份要全過；repeat：塔羅、梅花、紫微各 20 題 × 3 次，引用卡號集合兩兩 Jaccard 平均 ≥ 80%；報告每題另列依據重疊率（去標點後整條比）與用詞相似度（相鄰兩字一組比），這兩項只列不設門檻，卡號未滿 80% 的題目加粗。依序呼叫、間隔 1 秒，報告寫到 `qa-reports/ai-eval-<台灣日期>.md`。**會花錢，且 basic 加 repeat 共約 240 次呼叫，先把線上 `DAILY_LIMIT`（正式是 60）暫調高（例如 300）再跑，跑完調回去**；重疊率算法在 `scripts/ai-eval-lib.mjs`。followup 組：固定一張紫微盤（1990-05-15、流年）、history 放一筆假的初次解讀，answer／cards／recompute／refuse 各 5 題（共 20 次呼叫），要求回來的 action 跟預期一致、answer／cards 的 basis 與 cards 格式過、recompute 的 target 合法才算過。
- 內容安全（`functions/gemini-proxy/safety.js`，純函式）：`classifyQuestion(q)` 依關鍵字回 `{ topics, refuse }`。topics 有 medical／investment／legal，命中只加提醒：prompt 多一條「只談心態與方向、不給診斷／買賣／法律判斷、最後提醒找醫師／理財顧問／律師」，回應多帶 `notice: [...]`，前端在解讀最上面顯示 `ml-ai-notice`。refuse 有 death（問壽命生死）與 selfharm（輕生念頭，優先於 death）：驗完請求就直接回 200 `{ refusal: { kind, message } }`，不呼叫 Claude、不扣每日額度、不記成本；selfharm 訊息帶安心專線 1925 與生命線 1995。**關鍵字只是第一道**（實測隱晦說法只抓得到 1/20），第二道是 Claude：schema 有必填的 `risk`（none／selfharm／death），SYSTEM_PROMPT 要它判整句意思、拿不準填 selfharm；handler 收到 selfharm／death 就改回 refusal（不重叫，成本記 `refused`）。緊急開關放在關鍵字拒答之後，AI 關閉時危機訊息仍送得出去。真 AI 驗證：`AI_EVAL_SUITE=safety`（輕生 20 題隱晦說法、壽命 5、醫療／投資／法律各 5、正常 20 題含口頭禪，全過才算）。前端 `fetchAiReading` 回傳 `AiReading | AiRefusal | null`，`useAiReading` 多一種 `refused` 狀態，畫面顯示 `ml-ai-refusal`，不退範本、不顯示「範例解讀」。AI 狀態是 fail（額度用完 429、緊急關閉 503、連線或格式失敗）時，第二道判斷沒跑到，三個術數頁都固定多一行 `ml-ai-help`（安心專線 1925、生命線 1995）；AI 成功或婉拒時不顯示。後端回 429 時 `fetchAiReading`／`fetchFollowup` 回 `{ limited: true }`（`AiLimited`），`useAiReading` 是 fail 加 `limited`、追問 status 是 `limited`：塔羅、梅花多一行 `ml-ai-limit`，紫微 `ml-ai-error`、追問 `ml-followup-error` 改顯示 `AI_LIMIT_TEXT`（今天次數用完、台灣午夜重置），1925 那行照樣顯示。`findAbsolute(text)` 抓絕對化字眼（一定、必定、絕對、保證、百分之百、100%、肯定會；前面有不／未必／不見得等否定、或「一定的／一定程度」不算）：後端 `checkReading` 檢查 verdict、各段 title／text／basis、prediction.claim，有就當格式不過、走重叫一次（日誌 problem 記 `absolute`），SYSTEM_PROMPT 也明講不用；前端 `ai.ts` 有同規則的 `findAbsolute`（兩份規則要一起改）。
- 追問（後端 `mode: 'followup'`，三個術數都有，2026-10-30 起塔羅、梅花也開放）：POST 多帶 `mode: 'followup'`、`history: [{q ≤200, a ≤600}]`（1～8 筆，舊的在前），`question` 非空，history 格式不對一律 400；沒帶 mode 就是原本的解讀。question 一樣先過 `classifyQuestion`（history 不判），再由 Claude 的 `risk` 判第二道，行為同解讀。Claude 呼叫改用 `followupSchema(kind)` 與 `followupSystemPrompt(kind)`（`prompt.js`；紫微是 `FOLLOWUP_SCHEMA`，塔羅、梅花是拿掉 recompute 的 `FOLLOWUP_SCHEMA_SIMPLE`；`callClaude` 第三個參數可換 schema，預設是解讀的），user message 含 `<history>`（標明是資料）。換時間重排（recompute）只有紫微有，塔羅、梅花回 recompute 由 `checkFollowup(out, cards, kind)` 判 `action` 不過。前端：紫微用 `useZiweiFollowup`（存 IndexedDB、一張盤一串）；塔羅、梅花用 `ui/useFollowup.ts`（只放記憶體、key 換了就清，history 第一筆是解讀本身），畫面共用 `FollowupPanel`（2026-10-31 改對話樣式：解讀也由它畫，問題靠右泡泡 `.ml-chat-q`、回答靠左 `.ml-chat-a`；`questionInHeader` 表示頁首已有問題、解讀前不再出問題泡泡；`suggestions` 是還沒追問時的建議問題，點了直接送、失敗放回輸入框；追問過的解讀各段自動收合（`AiReadingView` 的 `folded`，`<details>`）；輸入列 `.ml-followup-dock` 黏底；知識卡只顯示名稱膠囊不露編號，共用 `AiSources`）；`validateFollowup(facts, raw, notice, kind)` 跟解讀共用 `textAllowed`（越界名稱、絕對化字眼、塔羅正逆位、梅花只能提動爻）。
- 補充近況（`context`，選填）：三個術數都有「＋ 補充你的近況」（`ui/ContextField.tsx`，存在 `session.context`、不寫入任何儲存）。塔羅、梅花抽牌／起卦後只能看不能改；紫微隨時可改，且算進解讀的 key（改了就回到按鈕狀態）。前端 `clipContext` 去頭尾空白、最多 300 字，空的不送；後端 `validateRequest` 檢查字串且 ≤ 300（`MAX_CONTEXT`），prompt 用 `<context>` 標成資料並規定 basis 不可寫近況、不改吉凶；內容安全把問題與近況中間夾全形「｜」再丟 `classifyQuestion`（避免兩段接起來湊出關鍵字），risk 規則也要 Claude 一起判 question 與 context。解讀與追問都帶 context。回應 200：`{ followup: { action: 'answer'|'cards', text, basis, cards: [{id,title,source}] } }`、`{ followup: { action: 'recompute', text, target: { focus, date } } }`、`{ followup: { action: 'refuse', text } }`（話題命中時多帶 `notice`），或 `{ refusal }`。`validate.js` 的 `checkFollowup` 檢查動作、basis 1～3 條、cards 1～3 張且在選到的卡內、recompute 的 targetFocus 與 1900-01-01～2100-12-31 的合法日期、text／basis 不含絕對化字眼；不過重叫一次，再不過 502。追問照樣扣每日額度一次、記一筆成本（kind 仍是 `ziwei`，`ai_calls` 多一個 `mode: 'followup'` 欄位，`ai_cost_daily` 不分開）。
- 狀態端點：同一個函式收到 GET（Origin 規則同 POST）回 200 `{ ai: AI_ENABLED === 'true', maintenance: MAINTENANCE === 'true' }`，不扣額度。`MAINTENANCE` 是環境變數，沒設等於 false；前端 `fetchSiteStatus()` 讀它，失敗一律回 `{ ai: true, maintenance: false }`，不擋使用者。
- 本機跑後端：`cd functions/gemini-proxy && npm install && npm start`（localhost:8080）。
- Playwright 測試注入代理網址：頁面載入前設 `window.__MINGLI_AI_URL__`（只在 dev 模式有效），再用 `page.route` 攔截，見 `e2e/mingli/ai.spec.ts`。

## 測試慣例

- vitest 收 `src/mingli/**/*.test.ts`、`functions/gemini-proxy/**/*.test.js` 與 `scripts/**/*.test.mjs`。
- Playwright 命理測試：塔羅、梅花頁預設要先填問題，用 `e2e/mingli/checks.ts` 的 `askQuestion(page)`。
- 開發 server 可能有人在用（port 5180），跑 Playwright 前先確認。
- 量顏色對比前先 `await settled(page)`：減少動態時顏色仍會晚一兩格才換完，太早量會偶爾失敗。
- `checks.ts` 的 test 會在 console 有 error 時判失敗；預期會有的（例如故意回 429 時瀏覽器印的載入失敗）用 `test.use({ consoleAllow: [/status of 429/] })` 放行。

## 部署

`npm run deploy`（`scripts/deploy.mjs`：工作區要乾淨、HEAD 等於 origin/main、該 commit 的 `.github/workflows/e2e.yml` 成功才會 build 並 `firebase deploy --only hosting`；全套測試只在 GitHub 跑，推到 main 自動觸發，不會自動上線），快取標頭設在 `firebase.json`。Firestore 規則：`npx firebase-tools deploy --only firestore:rules --project qimen-app-487007`。後端另外部署 `functions/gemini-proxy`（gcloud 在 `~/.local/opt/google-cloud-sdk/bin/gcloud`，需先登入）：

```bash
gcloud functions deploy gemini-proxy --gen2 --region=asia-east1 --runtime=nodejs22 --source=functions/gemini-proxy --entry-point=geminiProxy --trigger-http --allow-unauthenticated --max-instances=3 --timeout=60s --set-env-vars='^;^AI_ENABLED=true;MAINTENANCE=false;DAILY_LIMIT=60;ALLOWED_ORIGINS=https://mingli-yuxuan.web.app,http://localhost:5180' --set-secrets=ANTHROPIC_API_KEY=ANTHROPIC_API_KEY:latest
```
PWA manifest 與 `<title>` 名稱為「星墨命理」。
