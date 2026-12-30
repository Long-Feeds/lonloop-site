#!/usr/bin/env python3
"""警用频道的英语播报：文案 → edge-tts 合成 → 对讲机音色 → 打包。

产出：games/sundown/js/radiodata.js（英文字幕表）、games/sundown/sounds/radio-{base,isle,taihe,county}.bin
包格式：4 字节小端长度 + JSON {编号: [偏移, 长度]} + 一段段 mp3。跑完要再跑 stamp.py。
用法：python3 scripts/sundown/radio.py（原始合成结果缓存在 ~/.agents/workspace/sundown/radio-raw，只补缺的）
新加道路时在 PLACES 里补英文名；漏了的路游戏里会跳过地名，不会报错。
"""
import hashlib
import json
import struct
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2] / "games/sundown"
RAW = Path.home() / ".agents/workspace/sundown/radio-raw"
RAW.mkdir(parents=True, exist_ok=True)

# d 调度员；a b c 追在后面的警员；h 直升机；m 车外喊话
VOICE = {"d": ("en-US-AriaNeural", "+14%", "-4Hz"), "a": ("en-US-GuyNeural", "+22%", "+6Hz"), "b": ("en-US-ChristopherNeural", "+20%", "+4Hz"),
         "c": ("en-US-EricNeural", "+20%", "+4Hz"), "h": ("en-US-RogerNeural", "+12%", "-2Hz"), "m": ("en-US-SteffanNeural", "+10%", "+8Hz")}
# 编号: (声音, 字幕, 读法——和字幕一样就省略)
LINES = {
    "speed1": ("d", "All units, all units. We have a reckless driver."),
    "speed2": ("d", "Attention all units. Speeding vehicle, failing to stop."),
    "ram1": ("d", "All units, all units. Hit and run in progress."),
    "ram2": ("d", "Attention all units. Vehicle ramming traffic, driver is fleeing."),
    "go": ("d", "Units, respond."),
    "copy1": ("d", "Copy that. Backup is on the way."),
    "copy2": ("d", "Ten four. More units are rolling.", "Ten-four. More units are rolling."),
    "backup1": ("a", "He's not stopping! Requesting backup!"),
    "backup2": ("b", "Suspect refuses to pull over! I need backup!"),
    "star3a": ("d", "Heavy units are moving in. Set up roadblocks."),
    "star3b": ("d", "All units, this is now a level three pursuit. Get those roadblocks up."),
    "star4a": ("d", "All units, you are cleared to use force. Air support is inbound."),
    "star5a": ("d", "All units, all units! Stop that vehicle, whatever it takes!"),
    "hit1": ("b", "I'm hit! I'm hit! My car is done! Requesting backup!"),
    "hit2": ("c", "He just wrecked me! I'm out! Somebody get him!"),
    "hit3": ("a", "Officer needs assistance! He took out my car!"),
    "crash1": ("c", "I've crashed! I'm out of the pursuit! Keep going!"),
    "crash2": ("b", "Lost control, I'm out! Stay on him!"),
    "pit1": ("a", "Going for the PIT! Give me room!", "Going for the pit! Give me room!"),
    "pit2": ("b", "Lining up a PIT maneuver. Everybody, back off!", "Lining up a pit maneuver. Everybody, back off!"),
    "box1": ("c", "I'm in front of him! Slowing him down!"),
    "box2": ("a", "Box him in! Box him in! I'm on the front!"),
    "rb": ("d", "Roadblock is in position"),
    "rbspike": ("d", "Spike strips are down. Push him that way!"),
    "rbclosed": ("d", "The road is closed. Push him that way!"),
    "spk1": ("a", "Spikes got him! His tires are gone! Move in! Move in!"),
    "spk2": ("c", "Direct hit on the spikes! He's running on rims!"),
    "thru1": ("b", "He smashed right through the roadblock! I repeat, he broke through!"),
    "thru2": ("c", "Roadblock is down! He went straight through it!"),
    "miss1": ("a", "He got around the roadblock! Stay on him!"),
    "heli1": ("h", "Air One is overhead. We have eyes on the suspect."),
    "heli2": ("h", "This is Air One. I've got him in the spotlight."),
    "heliout": ("h", "Air One is low on fuel. Returning to base."),
    "found1": ("a", "There he is! I've got him!"),
    "found2": ("b", "I have visual! I have visual!"),
    "is": ("d", "Suspect is"),
    "still": ("d", "Suspect is still running"),
    "last": ("d", "Suspect was last seen"),
    "tip1": ("d", "We just got a call from a witness."),
    "turn": ("d", "All units, turn around."),
    "lost1": ("a", "I've lost him! No visual!"),
    "lost2": ("c", "He's gone! Does anybody see him?"),
    "perim": ("d", "Set up a perimeter. Search the area."),
    "near1": ("a", "I'm right behind him! I'm right on his bumper!"),
    "near2": ("b", "Fifty meters back. I'm on him."),
    "near3": ("c", "Hundred meters back and closing in."),
    "civ1": ("d", "Watch for civilians. Keep your distance."),
    "civ2": ("b", "Heads up, we've got civilians on the road!"),
    "shake1": ("a", "He's trying to shake us! Don't lose him!"),
    "shake2": ("c", "This guy can drive! Stay with him!"),
    "fast1": ("b", "He's too fast! I can't keep up! Get somebody in front of him!"),
    "fast2": ("a", "He's pulling away from me! I need units up ahead!"),
    "bust1": ("m", "Police! Turn off the engine! Hands on the wheel!"),
    "bust2": ("m", "Get out of the car! Hands where I can see them!"),
    "end1": ("a", "Suspect is in custody. Good work, everybody."),
    "end2": ("b", "We got him. Suspect is in custody."),
    "away1": ("d", "We've lost the suspect. All units, stand down."),
    "away2": ("d", "Suspect got away. All units, return to patrol."),
    "off": ("d", "off the road, in open country."),
}
CARS = {"lynk03": ("Lynk and Co 03 Plus", "Link and Co, oh three plus"), "su7": ("Xiaomi SU7", "Shyao-mee S U seven"), "ultra": ("Xiaomi SU7 Ultra", "Shyao-mee S U seven Ultra"), "yu7gt": ("Xiaomi YU7 GT", "Shyao-mee Y U seven G T"),
        "gt3rs": ("Porsche 911 GT3 RS", "Porsche nine eleven G T three R S"), "u9": ("Yangwang U9", "Yahng-wahng U nine"), "zeekr001": ("Zeekr 001 FR", "Zeeker double oh one F R"), "tank300": ("Tank 300", "Tank three hundred"),
        "hongguang": ("Wuling Hongguang minivan", "Woo-ling Hong-gwahng minivan"), "mc750s": ("McLaren 750S", "McLaren seven fifty S"), "revuelto": ("Lamborghini Revuelto", "Lamborghini Revwelto"), "sf90": ("Ferrari SF90", "Ferrari S F ninety"),
        "lynk07gt": ("Lynk and Co 07 GT wagon", "Link and Co, oh seven G T wagon"), "et5t": ("NIO ET5 Touring", "Neo E T five Touring"), "rs6": ("Audi RS 6 Avant", "Audi R S six Avant")}
for k, (t, s) in CARS.items():
    LINES["car:" + k] = ("d", f"Suspect vehicle is a{'n' if t[0] == 'A' else ''} {t}", f"Suspect vehicle is a{'n' if t[0] == 'A' else ''} {s},")
for i, s in enumerate(["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"]):
    LINES[f"dir{i}"] = ("d", f"Heading {s}.")
W1 = "zero one two three four five six seven eight nine".split()
TENS = "x ten twenty thirty forty fifty sixty seventy eighty ninety".split()
for v in range(40, 401, 10):
    h, t = v // 100, v % 100 // 10
    say = TENS[t] if not h else f"{W1[h]} hundred" if not t else f"{W1[h]} {TENS[t]}"
    LINES[f"kmh{v}"] = ("d", f"Speed {v}.", f"Speed, {say}.")

A, S, R, L, V = "Avenue", "Street", "Road", "Lane", "Village Road"
PLACES = {
    "isle": {"环岛海岸公路": "the Coastal Highway", "港湾镇环路": "the Harbor Loop", "中央大街": "Central Avenue", "灯塔路": "Lighthouse Road", "雪松岭山道": "Cedar Ridge Pass", "嘉年华大道": "Festival Avenue",
             "盐滩公路": "the Salt Flats Road", "松林北路": "North Pinewood Road", "东岬路": "East Cape Road"},
    "taihe": {"泉南高速 G72": ("the G72 Expressway", "the G seventy two Expressway"), "莆炎高速 G1517": ("the G1517 Expressway", "the G fifteen seventeen Expressway"), "澄江三角环线": "the Chengjiang Triangle", "大塘村路": "Datang Village Road",
              "东头村路": "Dongtou Village Road", "县道 X800": ("County Road X800", "County Road X eight hundred"), "105 国道": ("National Road 105", "National Road one oh five"), "105 国道南段": ("National Road 105 South", "National Road one oh five, south"),
              "工业园大道": "Industrial Park Avenue", "山前路": "Shanqian Road", "东塘路": "Dongtang Road", "泰和大道": "Taihe Avenue", "互通匝道": "the interchange ramp", "南江路": "Nanjiang Road", "西门路": "Ximen Road",
              "早住村路": ("Zaozhu Village Road", "Zow-joo Village Road"), "早住南路": ("South Zaozhu Road", "South Zow-joo Road"), "早住巷": ("Zaozhu Lane", "Zow-joo Lane"), "祠堂路": "Ancestral Hall Road"},
    "county": {"319 国道 · 泰和大桥": ("the Taihe Bridge", "the Taihe Bridge"), "105 国道": ("National Road 105", "National Road one oh five"), "国道连接线": "the National Road Connector", "X806 县道": ("County Road X806", "County Road X eight oh six"),
               "祥和大道南侧": "Xianghe Avenue South", "祥和大道北侧": "Xianghe Avenue North", "澄江广场东路": "Chengjiang Plaza East Road", "江南东路": "Jiangnan East Road", "晓渡南路": "Xiaodu South Road", "塘洲东路": "Tangzhou East Road",
               "塘洲西路": "Tangzhou West Road", "官溪北路": "Guanxi North Road", "胜利北路": "Shengli North Road", "官溪村路": "Guanxi Village Road", "永昌西街": "Yongchang West Street", "永泰西路": "Yongtai West Road", "工业大道": "Industrial Avenue"},
}
BASE = {"滨江": "Binjiang", "工农兵": "Gongnongbing", "澄江": "Chengjiang", "泰和": "Taihe", "杏岭": "Xingling", "白凤": "Baifeng", "龙潭": "Longtan", "钦顺": "Qinshun", "晓渡": "Xiaodu", "嘉禾": "Jiahe", "官溪": "Guanxi", "白口城": "Baikoucheng",
        "中山": "Zhongshan", "胜利": "Shengli", "上田": "Shangtian", "月池": "Yuechi", "泰鑫": "Taixin", "士奇": "Shiqi", "盟欧": "Meng'ou", "龙洲": "Longzhou", "子章": "Zizhang", "康复": "Kangfu", "解放": "Jiefang", "塘洲": "Tangzhou",
        "桔园": "Juyuan", "澄心": "Chengxin", "永泰": "Yongtai", "永昌": "Yongchang", "南门": "South Gate", "西门": "West Gate", "北门": "North Gate", "东门": "East Gate", "浅水湾": "Qianshuiwan", "西昌": "Xichang", "快阁": "Kuaige"}
NUM = {"二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10, "十一": 11, "十二": 12, "十三": 13, "十四": 14}
COUNTY = "滨江大道 工农兵大道 澄江大道 泰和大道 杏岭路 白凤大道 龙潭大道 钦顺路 晓渡路 嘉禾大道 官溪路 白口城路 中山路 胜利路 上田路 月池路 泰鑫路 士奇路 盟欧路 龙洲路 子章路 康复路 解放路 塘洲路 桔园路 澄心路 上田街 永泰路 澄江街 澄江街二 上田街二 澄江街三 永昌路 上田街三 上田街四 上田街五 澄江街四 月池街 月池街二 南门街 西门街 浅水湾街 北门街 浅水湾街二 白凤街 上田街六 澄江街五 澄江街六 西昌巷 南门巷二 澄江巷七 西门巷二 澄江巷八 澄江巷九 桔园巷 快阁巷 西昌巷二 东门巷 澄江巷十 澄江巷十一 澄江巷十二 澄江巷十三 澄江巷十四 西门巷三 上田巷七 桔园巷二 上田巷八 上田巷九 白凤巷二 白凤巷三 上田巷十 上田巷十一 白凤巷四 中山巷 白凤巷五 白凤巷六".split()
for n in COUNTY:
    b = max((k for k in BASE if n.startswith(k)), key=len)
    rest = n[len(b):]
    kind = next(k for k in ("大道", "路", "街", "巷") if rest.startswith(k))
    no = rest[len(kind):]
    PLACES["county"][n] = f"{BASE[b]} {dict(大道=A, 路=R, 街=S, 巷=L)[kind]}" + (f" {NUM[no]}" if no else "")


def synth(job):
    voice, text = job
    name, rate, pitch = VOICE[voice]
    f = RAW / (hashlib.sha1(f"{name}{rate}{pitch}{text}".encode()).hexdigest()[:16] + ".mp3")
    for _ in range(4):
        if f.exists() and f.stat().st_size > 800:
            return f
        subprocess.run([str(Path.home() / ".local/bin/edge-tts"), "-v", name, f"--rate={rate}", f"--pitch={pitch}", "-t", text, "--write-media", str(f)], capture_output=True)
    raise SystemExit(f"合成失败：{text}")


SR = 16000
FX = "highpass=f=340,highpass=f=340,lowpass=f=3200,lowpass=f=3600,equalizer=f=1700:t=q:w=0.9:g=5,acompressor=threshold=-26dB:ratio=7:attack=3:release=70:makeup=9dB"


def ff(args, data=None):
    r = subprocess.run(["ffmpeg", "-v", "error", *args], input=data, capture_output=True)
    if r.returncode:
        raise SystemExit(r.stderr.decode())
    return r.stdout


def cook(job):
    """掐头去尾 → 对讲机频带、压缩、轻微过载 → 统一响度 → mp3"""
    x = np.frombuffer(ff(["-i", str(synth(job)), "-af", FX, "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"]), np.int16) / 32768
    e = np.sqrt(np.convolve(x * x, np.ones(160) / 160, "same"))
    i = np.flatnonzero(e > e.max() * 0.03)
    x = x[max(0, i[0] - 240):i[-1] + 640]
    x = x / np.sqrt(np.mean(x * x)) * 0.2
    drive = 2.6 if job[0] == "m" else 1.7
    x = np.tanh(x * drive) / np.tanh(drive) * 0.8
    n = 80
    x[:n] *= np.linspace(0, 1, n); x[-n:] *= np.linspace(1, 0, n)
    return ff(["-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-", "-b:a", "24k", "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "-"], (x * 32767).astype("<i2").tobytes())


def pack(name, items):
    with ThreadPoolExecutor(6) as ex:
        clips = list(ex.map(cook, items.values()))
    idx, off = {}, 0
    for k, c in zip(items, clips):
        idx[k] = [off, len(c)]; off += len(c)
    head = json.dumps(idx, ensure_ascii=False, separators=(",", ":")).encode()
    (ROOT / f"sounds/radio-{name}.bin").write_bytes(struct.pack("<I", len(head)) + head + b"".join(clips))
    print(name, len(items), "段", round((off + len(head)) / 1024), "KB")


pack("base", {k: (v[0], v[-1]) for k, v in LINES.items()})
SAY = {"Taihe": "Tie-huh", "Xianghe": "Shyahng-huh", "Jiahe": "Jyah-huh", "Kangfu": "Kahng-foo", "Meng'ou": "Mung-oh", "Baifeng": "Bye-fung"}  # 英语嗓子按拼写念会走样的


def spoken(p):
    t, s = p if isinstance(p, tuple) else (p, p)
    for a, b in SAY.items():
        s = s.replace(a, b)
    return t, s



for m, ps in PLACES.items():
    pack(m, {"p:" + k: ("d", f"on {spoken(p)[1]}.") for k, p in ps.items()})
places = {}
for ps in PLACES.values():
    for k, p in ps.items():
        places[k] = spoken(p)[0]
js = "// 自动生成：python3 scripts/sundown/radio.py，不要手改\n// 编号: [声音, 英文字幕]\nexport const LINES = {\n" + "".join(f"  {json.dumps(k)}: {json.dumps([v[0], v[1]])},\n" for k, v in LINES.items()) + "};\nexport const PLACES = " + json.dumps(places, ensure_ascii=False, separators=(", ", ": ")) + ";\n"
(ROOT / "js/radiodata.js").write_text(js)
