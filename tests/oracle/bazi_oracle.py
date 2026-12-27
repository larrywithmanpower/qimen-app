# 八字標準答案：獨立的 Python 第二套算法，不 import 任何 JS，也沒有用 lunar-javascript
# 來源：
#   節氣時刻、農曆年 —— Python 套件 sxtwl 2.0.7（壽星天文曆的 C++ 版）
#   節氣時刻再核對 —— Python 套件 ephem 4（XEphem 的 VSOP87 星曆，跟 sxtwl 不同來源），兩邊差超過 60 秒就停下來
#   日柱 —— 儒略日公式（JDN + 49）% 60 自己算，再跟 sxtwl 的日柱核對
#   年柱、月柱（五虎遁）、時柱（五鼠遁）、藏干、十神、長生、納音、旬空、大運、神煞、刑沖合害 —— 照傳統口訣在這支檔案另外寫
# 執行：pip install sxtwl ephem && python3 tests/oracle/bazi_oracle.py
# 讀 bazi_cases.json，輸出 bazi_answers.json（答案檔只能由這支程式產生，不可為了讓測試過而手改）
import json, math, os
from datetime import datetime, timedelta
from itertools import combinations
import ephem
import sxtwl

GAN, ZHI = '甲乙丙丁戊己庚辛壬癸', '子丑寅卯辰巳午未申酉戌亥'
WX_GAN = dict(zip(GAN, '木木火火土土金金水水'))
SHENG = {'木': '火', '火': '土', '土': '金', '金': '水', '水': '木'}
KE = {'木': '土', '土': '水', '水': '火', '火': '金', '金': '木'}
yang = lambda g: GAN.index(g) % 2 == 0
gz = lambda n: GAN[n % 10] + ZHI[n % 12]
gz_no = lambda s: next(n for n in range(60) if gz(n) == s)

# 地支藏干，本氣在前（子癸 丑己癸辛 寅甲丙戊 …）
CANG = dict(zip(ZHI, ['癸', '己癸辛', '甲丙戊', '乙', '戊乙癸', '丙庚戊', '丁己', '己丁乙', '庚壬戊', '辛', '戊辛丁', '壬甲']))
NAYIN = ('海中金 爐中火 大林木 路旁土 劍鋒金 山頭火 澗下水 城頭土 白蠟金 楊柳木 泉中水 屋上土 霹靂火 松柏木 長流水 '
         '沙中金 山下火 平地木 壁上土 金箔金 覆燈火 天河水 大驛土 釵釧金 桑柘木 大溪水 沙中土 天上火 石榴木 大海水').split()
CHANGSHENG = '長生 沐浴 冠帶 臨官 帝旺 衰 病 死 墓 絕 胎 養'.split()
# 長生起點：甲亥 丙戊寅 庚巳 壬申（順行）；乙午 丁己酉 辛子 癸卯（逆行）
CS_START = dict(甲='亥', 丙='寅', 戊='寅', 庚='巳', 壬='申', 乙='午', 丁='酉', 己='酉', 辛='子', 癸='卯')

def shishen(day, g):
    a, b, same = WX_GAN[day], WX_GAN[g], yang(day) == yang(g)
    if a == b: return '比肩' if same else '劫財'
    if SHENG[a] == b: return '食神' if same else '傷官'
    if KE[a] == b: return '偏財' if same else '正財'
    if KE[b] == a: return '七殺' if same else '正官'
    return '偏印' if same else '正印'

def changsheng(day, z):
    d = ZHI.index(z) - ZHI.index(CS_START[day])
    return CHANGSHENG[(d if yang(day) else -d) % 12]

# ───── 節氣（台灣／北京時間 UTC+8） ─────
def ephem_term(approx, lon):
    """用 ephem 從 approx 附近找太陽視黃經＝lon 的時刻"""
    t = ephem.Date(approx - timedelta(hours=8))
    for _ in range(12):
        s = ephem.Sun(t)
        cur = math.degrees(float(ephem.Ecliptic(ephem.Equatorial(s.g_ra, s.g_dec, epoch=t), epoch=t).lon))
        t = ephem.Date(t + ((lon - cur + 180) % 360 - 180) * 365.2422 / 360)
    return t.datetime() + timedelta(hours=8)

max_gap = 0
def jies(year):
    """year 年前後的「節」（不含中氣）：[(時刻, 月支序)]，立春＝寅"""
    global max_gap
    seen = {}
    for y in (year - 1, year, year + 1):
        for j in sxtwl.getJieQiByYear(y):
            if j.jqIndex % 2 == 0: continue  # 奇數＝節：1 小寒 3 立春 5 驚蟄 …
            t = sxtwl.JD2DD(j.jd)
            at = datetime(int(t.Y), int(t.M), int(t.D), int(t.h), int(t.m)) + timedelta(seconds=float(t.s))
            seen[at.strftime('%Y%m%d')] = (at, (j.jqIndex + 1) // 2 % 12, j.jqIndex)
    out = sorted(seen.values())
    for at, _, idx in out:
        if at.year != year: continue
        gap = abs((ephem_term(at, (270 + 15 * idx) % 360) - at).total_seconds())
        assert gap < 60, f'節氣兩個來源差 {gap:.0f} 秒：{at}'
        max_gap = max(max_gap, gap)
    return [(at, z) for at, z, _ in out]

# ───── 神煞、刑沖合害 ─────
group = lambda table: {z: v for zs, v in table.items() for z in zs}
YIMA = group({'申子辰': '寅', '寅午戌': '申', '巳酉丑': '亥', '亥卯未': '巳'})
TAOHUA = group({'申子辰': '酉', '寅午戌': '卯', '巳酉丑': '午', '亥卯未': '子'})
HUAGAI = group({'申子辰': '辰', '寅午戌': '戌', '巳酉丑': '丑', '亥卯未': '未'})
TIANYI = group({'甲戊庚': '丑未', '乙己': '子申', '丙丁': '亥酉', '壬癸': '卯巳', '辛': '寅午'})
WENCHANG = dict(zip(GAN, '巳午申酉申酉亥子寅卯'))

def shensha(pillars, void):
    day, ref = pillars['日'], [pillars['年'][1], pillars['日'][1]]
    out = {}
    for k, p in pillars.items():
        z, hit = p[1], []
        if z in TIANYI[day[0]]: hit.append('天乙貴人')
        if z == WENCHANG[day[0]]: hit.append('文昌')
        for name, table in (('驛馬', YIMA), ('桃花', TAOHUA), ('華蓋', HUAGAI)):
            if any(table[r] == z for r in ref): hit.append(name)
        if k == '日' and p in ('庚辰', '庚戌', '壬辰', '戊戌'): hit.append('魁罡')
        if z in void: hit.append('空亡')
        out[k] = sorted(hit)
    return out

def relations(pillars):
    zs = {k: p[1] for k, p in pillars.items()}
    out = {k: set() for k in zs}
    pair_tables = [('沖', '子午 丑未 寅申 卯酉 辰戌 巳亥'), ('合', '子丑 寅亥 卯戌 辰酉 巳申 午未'),
                   ('害', '子未 丑午 寅巳 卯辰 申亥 酉戌'), ('刑', '子卯')]
    def add(label, members):
        for k in zs:
            if zs[k] in members: out[k].add(label)
    have = set(zs.values())
    for name, pairs in pair_tables:
        for p in pairs.split():
            if set(p) <= have: add(p + name, p)
    for t in '申子辰 亥卯未 寅午戌 巳酉丑'.split():
        if set(t) <= have: add(t + '三合', t)
    for t, pairs in (('寅巳申', '寅巳 巳申 寅申'), ('丑戌未', '丑戌 戌未 丑未')):
        if set(t) <= have: add(t + '三刑', t)
        else:
            for p in pairs.split():
                if set(p) <= have: add(p + '刑', p)
    for z in '辰午酉亥':
        if list(zs.values()).count(z) >= 2: add(z + z + '自刑', z)
    return {k: sorted(v) for k, v in out.items()}

def add_months(t, n):
    m = t.month - 1 + n
    y, m = t.year + m // 12, m % 12 + 1
    for d in range(t.day, 27, -1):  # 月底沒有那一天就退到月底
        try: return t.replace(year=y, month=m, day=d)
        except ValueError: pass
    return t.replace(year=y, month=m)

def build(c):
    known = c['time'] is not None
    y, mo, d = map(int, c['date'].split('-'))
    hh, mm = map(int, (c['time'] or '12:00').split(':'))  # 不知時辰：年月柱與起運用中午估
    at = datetime(y, mo, d, hh, mm)
    js = jies(y)
    prev = max(j for j in js if j[0] <= at)
    nxt = min(j for j in js if j[0] > at)

    # 年柱：立春（月支序 2＝寅）換年
    lichun = next(t for t, z in js if z == 2 and t.year == y)
    gz_year = y if at >= lichun else y - 1
    year = gz(gz_year - 4)
    # 月柱：上一個節決定月支；五虎遁：甲己之年丙作首
    yue = (prev[1] - 2) % 12  # 寅月＝0
    month = GAN[(GAN.index(year[0]) % 5 * 2 + 2 + yue) % 10] + ZHI[prev[1]]
    # 日柱：23:00 起算隔天。儒略日 +49 除以 60 的餘數
    day_date = (at + timedelta(days=1 if hh == 23 else 0)).date()
    day = gz(day_date.toordinal() + 1721425 + 49)
    s = sxtwl.fromSolar(day_date.year, day_date.month, day_date.day).getDayGZ()
    assert day == GAN[s.tg] + ZHI[s.dz], '日柱兩個來源不同'
    pillars = {'年': year, '月': month, '日': day}
    if known:  # 五鼠遁：甲己還加甲
        h = (hh + 1) // 2 % 12
        pillars['時'] = GAN[(GAN.index(day[0]) % 5 * 2 + h) % 10] + ZHI[h]

    me = day[0]
    xun = gz_no(day) // 10 * 10
    void = ZHI[(xun + 10) % 12] + ZHI[(xun + 11) % 12]
    sha, rel = shensha(pillars, void), relations(pillars)
    cols = {}
    count = dict.fromkeys('木火土金水', 0)
    for k, p in pillars.items():
        for g in p[0] + CANG[p[1]]: count[WX_GAN[g]] += 1
        cols[k] = {'干支': p, '十神': '日主' if k == '日' else shishen(me, p[0]), '藏干': list(CANG[p[1]]),
                   '副星': [shishen(me, g) for g in CANG[p[1]]], '長生': changsheng(me, p[1]),
                   '納音': NAYIN[gz_no(p) // 2], '神煞': sha[k], '刑沖合害': rel[k]}

    # 大運：陽年男、陰年女順行；三天折一年（4320 分＝1 年、360 分＝1 月、12 分＝1 天、1 分＝2 小時）
    fwd = yang(year[0]) == (c['gender'] == '男')
    a, b = (at, nxt[0]) if fwd else (prev[0], at)
    mins = int((b.replace(second=0, microsecond=0) - a.replace(second=0, microsecond=0)).total_seconds() // 60)
    yy, r = divmod(mins, 4320); mon, r = divmod(r, 360); dd, r = divmod(r, 12)
    start = add_months(at, yy * 12 + mon) + timedelta(days=dd, hours=r * 2)
    birth_lunar_year = sxtwl.fromSolar(y, mo, d).getLunarYear()  # 虛歲：出生那個農曆年算 1 歲
    steps = []
    for n in range(1, 10):
        p = gz(gz_no(month) + (n if fwd else -n))
        sy = start.year + (n - 1) * 10
        steps.append({'干支': p, '干十神': shishen(me, p[0]), '支十神': shishen(me, CANG[p[1]][0]), '起始年': sy,
                      '虛歲': sy - birth_lunar_year + 1, '流年': [gz(sy + i - 4) for i in range(10)]})
    return {'四柱': cols, '空亡': void, '五行': count,
            '大運': {'方向': '順行' if fwd else '逆行', '起運': [yy, mon, dd], '步': steps}}

here = os.path.dirname(os.path.abspath(__file__))
cases = json.load(open(os.path.join(here, 'bazi_cases.json'), encoding='utf-8'))
answers = {str(c['id']): build(c) for c in cases}

# 自檢：案例組成要符合驗收條件
count = lambda t: sum(c['type'] == t for c in cases)
assert len(cases) == 30 and (count('立春前'), count('立春後'), count('節前'), count('節後')) == (2, 2, 3, 3)
assert (count('23點後'), count('0點後'), count('閏月'), count('不知時辰')) == (3, 2, 2, 2)
assert sum(c['gender'] == '男' for c in cases) == 15, sum(c['gender'] == '男' for c in cases)
fwds = sum(a['大運']['方向'] == '順行' for a in answers.values())
assert fwds == 15, f'順行 {fwds}'
assert {int(c['date'][:3]) for c in cases} >= set(range(194, 203))  # 1940～2020 年代都有
# 自檢：公開可查的日子（1949-10-01 甲子日、2000-01-01 戊午日）
for ymd, want in (((1949, 10, 1), '甲子'), ((2000, 1, 1), '戊午')):
    assert gz(datetime(*ymd).toordinal() + 1721425 + 49) == want

with open(os.path.join(here, 'bazi_answers.json'), 'w', encoding='utf-8') as f:  # 一案一行，改動時看得出是哪一案
    f.write('{\n' + ',\n'.join(f'"{k}": {json.dumps(v, ensure_ascii=False)}' for k, v in answers.items()) + '\n}\n')
print(f'已輸出 {len(answers)} 案；節氣兩個來源最大差 {max_gap:.1f} 秒；順行 {fwds}、逆行 {len(cases) - fwds}')
