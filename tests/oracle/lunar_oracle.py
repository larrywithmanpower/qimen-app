# 國曆／農曆對照的標準答案：不用網站所用的 lunar-javascript
# 來源（兩套要一致才寫檔）：
#   sxtwl 2.0.7（壽星天文曆，用天文算法推朔與節氣）
#   lunardate 0.3.1（查表，資料來自香港天文台公布的農曆對照表）
# 執行：pip install sxtwl lunardate && python3 tests/oracle/lunar_oracle.py
# 輸出 lunar_answers.json（只能由這支程式產生，不可為了讓測試過而手改）
import json, os
import sxtwl
from lunardate import LunarDate

# [類別, 農曆年, 月, 日, 閏月]；日寫 0 代表那個月的最後一天（大月 30、小月 29）
CASES = [
    ['閏月', 1984, 10, 1, True], ['閏月', 1990, 5, 15, True], ['閏月', 2001, 4, 0, True], ['閏月', 2020, 4, 1, True],
    ['閏月', 2023, 2, 0, True], ['閏月', 2025, 6, 10, True], ['閏月', 2033, 11, 1, True],
    ['閏月的前一個月', 1990, 5, 15, False], ['閏月的前一個月', 2023, 2, 0, False],
    ['大小月月底', 1975, 6, 0, False], ['大小月月底', 1988, 1, 0, False], ['大小月月底', 1996, 3, 0, False], ['大小月月底', 2010, 12, 0, False],
    ['農曆年前後', 1985, 1, 1, False], ['農曆年前後', 1999, 12, 0, False], ['農曆年前後', 2000, 1, 1, False], ['農曆年前後', 2008, 12, 0, False],
    ['農曆年前後', 2024, 12, 0, False], ['農曆年前後', 2025, 1, 1, False],
    ['一般', 1912, 1, 1, False], ['一般', 1949, 8, 15, False], ['一般', 1964, 7, 7, False], ['一般', 1978, 9, 9, False],
    ['一般', 1992, 11, 11, False], ['一般', 2015, 5, 5, False], ['一般', 2026, 8, 15, False],
]
out = []
def last_day(y, m, leap):
    try:
        LunarDate(y, m, 30, leap).to_solar_date()
        return 30
    except ValueError:
        return 29

for kind, y, m, d, leap in CASES:
    d = d or last_day(y, m, leap)
    a = LunarDate(y, m, d, leap).to_solar_date()
    s = sxtwl.fromLunar(y, m, d, leap)
    b = (s.getSolarYear(), s.getSolarMonth(), s.getSolarDay())
    assert (a.year, a.month, a.day) == b, (kind, y, m, d, leap, a, b)
    out.append(dict(kind=kind, y=y, m=m, d=d, leap=leap, solar=f'{b[0]:04d}-{b[1]:02d}-{b[2]:02d}'))
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lunar_answers.json')
with open(path, 'w', encoding='utf-8') as f:
    f.write('[\n' + ',\n'.join('  ' + json.dumps(o, ensure_ascii=False) for o in out) + '\n]\n')
print(len(out), '組，兩套來源一致')
