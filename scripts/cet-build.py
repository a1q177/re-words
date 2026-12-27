"""Regenerate the two compact study lists from a local checkout of skywind3000/ECDICT.

python3 scripts/cet-build.py /path/to/ECDICT
No network access, browser packages or extra build steps required by the app.
"""
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1])
COMMIT = "39cfb9672c0906b63569e0453c2e6abfb9ab182a"
NAMES = {
    "reservior": "reservoir", "uptodate": "up-to-date", "CORE": "core", "FAX": "fax",
    "Conservative": "conservative", "Pole": "pole", "Polish": "polish", "Saint": "saint",
    "Mister": "mister", "cigaret": "cigarette",
}

# Missing transcriptions, ambiguous separators, alternate forms and damaged source characters.
IPA = {
    "primate": "ˈpraɪmeɪt",
    "content": "ˈkɒntent, kənˈtent", "separate": "ˈsepərət, ˈsepəreɪt",
    "up-to-date": "ˌʌp tə ˈdeɪt",
    "record": "ˈrekɔːd, rɪˈkɔːd", "graduate": "ˈɡrædʒuət, ˈɡrædʒueɪt",
    "advocate": "ˈædvəkət, ˈædvəkeɪt", "increase": "ˈɪŋkriːs, ɪnˈkriːs",
    "permit": "ˈpɜːmɪt, pəˈmɪt", "project": "ˈprɒdʒekt, prəˈdʒekt",
    "progress": "ˈprəʊɡres, prəˈɡres", "process": "ˈprəʊses", "maximum": "ˈmæksɪməm",
    "decrease": "ˈdiːkriːs, dɪˈkriːs", "promote": "prəˈməʊt", "area": "ˈeəriə",
    "B.C.": "ˌbiːˈsiː", "P.M.": "ˌpiːˈem", "abuse": "əˈbjuːs, əˈbjuːz",
    "alloy": "ˈælɔɪ, əˈlɔɪ", "ally": "ˈælaɪ, əˈlaɪ", "argue": "ˈɑːɡjuː",
    "association": "əˌsəʊsiˈeɪʃən", "bath": "bɑːθ", "bow": "bəʊ, baʊ",
    "brass": "brɑːs", "cast": "kɑːst", "castle": "ˈkɑːsəl", "chance": "tʃɑːns",
    "cigarette": "ˌsɪɡəˈret", "cloth": "klɒθ", "collaboration": "kəˌlæbəˈreɪʃən",
    "conduct": "ˈkɒndʌkt, kənˈdʌkt", "consistently": "kənˈsɪstəntli",
    "consultancy": "kənˈsʌltənsi", "conversely": "ˈkɒnvɜːsli", "desert": "ˈdezət, dɪˈzɜːt",
    "directly": "dɪˈrektli", "disillusioned": "ˌdɪsɪˈluːʒənd", "distil": "dɪˈstɪl",
    "draft": "drɑːft", "ego": "ˈiːɡəʊ", "essay": "ˈeseɪ", "everyday": "ˈevrideɪ",
    "extraordinarily": "ɪkˈstrɔːdənərəli", "firework": "ˈfaɪəwɜːk", "first-rate": "ˌfɜːstˈreɪt",
    "forthcoming": "ˌfɔːθˈkʌmɪŋ", "garage": "ˈɡærɑːʒ", "grants": "ɡrɑːnts",
    "hypotheses": "haɪˈpɒθəsiːz", "indefinitely": "ɪnˈdefɪnətli",
    "instinctively": "ɪnˈstɪŋktɪvli", "intellectually": "ˌɪntəˈlektʃuəli",
    "inversely": "ɪnˈvɜːsli", "ironically": "aɪˈrɒnɪkli", "issue": "ˈɪʃuː",
    "lead": "liːd, led", "living-room": "ˈlɪvɪŋ ruːm", "master": "ˈmɑːstə",
    "paradoxically": "ˌpærəˈdɒksɪkli", "patent": "ˈpeɪtənt", "permanently": "ˈpɜːmənəntli",
    "philanthropic": "ˌfɪlənˈθrɒpɪk", "positively": "ˈpɒzətɪvli", "prayer": "preə",
    "predominantly": "prɪˈdɒmɪnəntli", "pronunciation": "prəˌnʌnsiˈeɪʃən",
    "rainforest": "ˈreɪnfɒrɪst", "ranch": "rɑːntʃ", "refute": "rɪˈfjuːt",
    "reservoir": "ˈrezəvwɑː", "row": "rəʊ, raʊ", "simultaneously": "ˌsɪməlˈteɪniəsli",
    "sitting-room": "ˈsɪtɪŋ ruːm", "so-called": "ˌsəʊˈkɔːld", "sow": "səʊ, saʊ",
    "statue": "ˈstætʃuː", "suit": "suːt", "superficially": "ˌsuːpəˈfɪʃəli",
    "surprisingly": "səˈpraɪzɪŋli", "tear": "tɪə, teə", "theatre": "ˈθɪətə",
    "unfortunately": "ʌnˈfɔːtʃənətli", "universally": "ˌjuːnɪˈvɜːsəli",
    "vacuum": "ˈvækjuːm", "videotape": "ˈvɪdiəʊteɪp", "vitamine": "ˈvɪtəmɪn",
    "vividly": "ˈvɪvɪdli", "waggon": "ˈwæɡən", "well-known": "ˌwelˈnəʊn",
    "world-wide": "ˌwɜːldˈwaɪd", "x-ray": "ˈeks reɪ",
}


def phonetic(word, text):
    if word in IPA:
        return IPA[word]
    p = text.strip().translate(str.maketrans("әє^g.,'", "əeɡɡˌˌˈ"))
    if p.count("ˈ") > 1:
        p = p.replace("ˈ", "ˌ", p.count("ˈ") - 1)
    p = p.replace("ɒ:", "ɔ:").replace("ə:", "ɜ:").replace(":", "ː")
    p = p.replace("ɒi", "ɔɪ").replace("ou", "əʊ").replace("əu", "əʊ").replace("au", "aʊ")
    p = re.sub("([ae])i", r"\1ɪ", p)
    p = re.sub("i(?!ː|$)", "ɪ", p)
    return re.sub("u(?!ː|[aeɪ])", "ʊ", p)


# Prefer short, current, general-purpose glosses to specialist usages.
GLOSSES = {
    "turkey": "n. 火鸡，火鸡肉；Turkey 土耳其", "mercury": "n. 汞，水银；Mercury 水星",
    "foster": "v. 促进，培养，寄养；adj. 提供寄养的",
    "exhaustion": "n. 精疲力竭，耗尽", "communicate": "v. 交流，沟通，传达",
    "primate": "n. 灵长类动物，大主教", "commitment": "n. 承诺，投入，责任",
    "vital": "adj. 至关重要的，维持生命所必需的", "vitally": "adv. 极其，至关重要地",
    "review": "n. 复习，评审，评论；v. 复习，回顾，审查", "yielding": "adj. 柔软的，易弯曲的，顺从的",
    "yield": "v. 产生，屈服，让步；n. 产量，收益",
    "automatic": "adj. 自动的，无意识的；n. 自动装置", "natural": "adj. 自然的，天然的，天生的；n. 天生擅长某事的人",
    "tidy": "adj. 整洁的，有条理的；v. 收拾，整理", "super": "adj. 极好的，超级的；adv. 非常",
    "queue": "n. 队列，等候的行列；v. 排队等候", "general": "adj. 一般的，普遍的，总体的；n. 将军",
    "normal": "adj. 正常的，普通的；n. 常态", "content": "n. 内容，含量；adj. 满意的，满足的",
    "annual": "adj. 每年的，年度的；n. 年刊", "basic": "adj. 基本的，基础的；n. 基本原理",
    "blind": "adj. 失明的，盲目的；v. 使看不见；n. 百叶窗", "brief": "adj. 简短的，短暂的；n. 摘要；v. 简要介绍",
    "brute": "adj. 仅凭蛮力的，野蛮的；n. 粗暴的人", "calm": "adj. 平静的，冷静的；v. 使镇静；n. 平静",
    "complex": "adj. 复杂的；n. 建筑群，综合体，情结", "concrete": "adj. 具体的，实在的；n. 混凝土",
    "consequent": "adj. 随之发生的，由此引起的", "constant": "adj. 持续的，不变的；n. 常数",
    "cordial": "adj. 热诚的，友好的", "current": "adj. 目前的，现行的；n. 水流，电流，潮流",
    "counter": "n. 柜台，计数器；v. 反驳，抵消；adv. 相反地", "due": "adj. 到期的，预定的，应得的",
    "earnest": "adj. 认真的，诚恳的", "edible": "adj. 可食用的", "fair": "adj. 公平的，尚可的，浅色的；n. 集市，展览会",
    "feeling": "n. 感觉，感情，印象", "raw": "adj. 生的，未加工的，原始的", "queer": "adj. 奇怪的，反常的",
    "resolute": "adj. 坚决的，果断的", "rough": "adj. 粗糙的，粗略的，艰难的，粗暴的",
    "safe": "adj. 安全的，平安的；n. 保险箱", "separate": "adj. 分开的，单独的；v. 分离，区分",
    "shallow": "adj. 浅的，肤浅的", "sharp": "adj. 锋利的，敏锐的，急剧的，尖刻的；adv. 整点",
    "shy": "adj. 害羞的，胆怯的；v. 退缩", "slight": "adj. 轻微的，少量的；v. 轻视",
    "special": "adj. 特殊的，专门的；n. 特色菜，特价品", "specific": "adj. 具体的，特定的，明确的",
    "stable": "adj. 稳定的，稳固的；n. 马厩", "steep": "adj. 陡峭的，急剧的，昂贵的；v. 浸泡",
    "stock": "n. 库存，股票，储备，汤底；v. 储备，备有", "substantial": "adj. 大量的，实质的，坚固的",
    "swift": "adj. 迅速的，敏捷的；n. 雨燕", "tough": "adj. 艰难的，坚韧的，强硬的",
    "transverse": "adj. 横向的，横切的", "worthy": "adj. 值得的，值得尊敬的",
    "sophisticate": "n. 老练的人，见多识广的人；v. 使复杂化", "pore": "n. 毛孔，气孔；v. 仔细阅读，钻研",
    "xerox": "v. 复印；n. 复印件", "outskirt": "n. 市郊，边缘地带（通常用复数 outskirts）",
    "access": "n. 通道，使用权，接触机会；vt. 访问，获取",
    "accident": "n. 事故，意外，偶然的事", "actually": "adv. 实际上，事实上",
    "address": "n. 地址，演讲；vt. 处理，向…讲话", "approach": "n. 方法，途径；v. 靠近，着手处理",
    "ass": "n. 驴，傻瓜", "auto": "n. 汽车", "benefit": "n. 益处，福利；v. 使受益，得益于",
    "conduct": "n. 行为，举止；v. 实施，引导，指挥，传导", "despite": "prep. 尽管，即使",
    "goose": "n. 鹅，鹅肉", "graduate": "n. 毕业生；v. 毕业，授予学位",
    "hardy": "adj. 强健的，能适应恶劣环境的，耐寒的", "impact": "n. 影响，冲击；v. 影响，撞击",
    "increase": "n. 增加，增长；v. 增加，提高", "main": "adj. 主要的，最重要的；n. 干线，主管道",
    "maximum": "n. 最大值，上限；adj. 最大的", "memory": "n. 记忆力，回忆，内存",
    "monitor": "v. 监测，监督；n. 显示器，监视器，班长", "notable": "adj. 显著的，值得注意的；n. 名人",
    "offer": "v. 提供，主动提出；n. 提议，报价", "power": "n. 力量，权力，电力，能力；v. 为…提供动力",
    "pressure": "n. 压力，压强，催促；vt. 对…施压", "primary": "adj. 首要的，初级的，小学的",
    "process": "n. 过程，步骤；vt. 加工，处理", "project": "n. 项目，计划；v. 预测，投射，突出",
    "record": "n. 记录，档案，唱片；v. 记录，录音", "savage": "adj. 凶猛的，残暴的；v. 猛烈攻击",
    "separately": "adv. 单独地，分别地", "soul": "n. 灵魂，心灵，精神，精髓",
    "stew": "n. 炖菜；v. 炖，焖，焦虑", "stiff": "adj. 僵硬的，生硬的，严格的，艰难的",
    "taper": "v. 逐渐变细，逐渐减少；n. 细蜡烛", "tender": "adj. 柔软的，温柔的；n. 投标；v. 提出，投标",
    "within": "prep. 在…之内；adv. 在里面", "B.C.": "abbr. 公元前", "P.M.": "abbr. 午后，下午", "Jupiter": "n. 木星，朱庇特",
    "abandon": "vt. 放弃，抛弃，遗弃", "abbreviation": "n. 缩写，缩略词",
    "abide": "v. 遵守，忍受，居住", "ability": "n. 能力，才干",
    "abnormal": "adj. 异常的，反常的", "aboard": "adv. 在船、飞机或车上；prep. 登上",
    "abolish": "vt. 废除，取消", "abrupt": "adj. 突然的，唐突的，陡峭的",
    "absence": "n. 缺席，不在，缺乏", "absent": "adj. 缺席的，心不在焉的",
    "absolute": "adj. 绝对的，完全的", "absorb": "vt. 吸收，理解，使专注",
    "abstract": "adj. 抽象的；n. 摘要；v. 提取，概括",
    "academic": "adj. 学术的，学院的；n. 高校教师，学者",
    "account": "n. 账户，叙述，解释；v. 解释，占（比例）",
    "acknowledge": "vt. 承认，确认收到，致谢", "antisocial": "adj. 反社会的，不合群的",
    "attent": "adj. 专心的，留意的（旧用法）", "confidence": "n. 信心，信任，把握",
    "consistently": "adv. 始终如一地，一贯地", "consultancy": "n. 咨询服务，咨询公司",
    "crippling": "adj. 造成严重损害的，使瘫痪的", "data": "n. 数据，资料",
    "decline": "v. 下降，衰退，婉拒；n. 减少，衰落", "distil": "vt. 蒸馏，提炼",
    "equipe": "n. 团队，运动队（源自法语）", "extraordinarily": "adv. 非常，格外",
    "firework": "n. 烟花，焰火", "funding": "n. 资金，资助", "grammar": "n. 语法，语法书",
    "grants": "n. 补助金，拨款（grant 的复数）", "ice-cream": "n. 冰淇淋",
    "internet": "n. 互联网，因特网", "ironically": "adv. 讽刺地，出人意料地",
    "negro": "n. 对黑人的旧称（现有冒犯意味，避免使用）", "paradox": "n. 悖论，自相矛盾的事",
    "paradoxically": "adv. 看似矛盾地，反常地", "pole": "n. 杆，极点，磁极",
    "polish": "v. 擦亮，润色，改进；n. 上光剂，光泽", "positively": "adv. 积极地，肯定地",
    "predominantly": "adv. 主要地，占支配地位地", "quality": "n. 质量，品质，特性；adj. 优质的",
    "rainforest": "n. 雨林", "reflexion": "n. 反射，映像，思考（reflection 的异体）",
    "refresh": "v. 使恢复精神，刷新，唤起", "regular": "adj. 有规律的，定期的，常规的；n. 常客",
    "reservoir": "n. 水库，蓄水池，储备", "retain": "vt. 保留，保持，记住",
    "stale": "adj. 不新鲜的，陈腐的", "superficially": "adv. 表面上，肤浅地",
    "surprisingly": "adv. 出人意料地，令人惊讶地", "theatre": "n. 剧院，戏剧，手术室",
    "up-to-date": "adj. 最新的，跟上时代的", "videotape": "n. 录像带；v. 录像",
    "vitamine": "n. 维生素（vitamin 的旧拼法）", "vividly": "adv. 生动地，清晰地",
    "x-ray": "n. X 射线，X 光片；v. 用 X 光检查",
}


def meaning(word, text):
    if word in GLOSSES:
        return GLOSSES[word].split(" ", 1)
    parts = []
    for line in text.split(r"\n"):
        match = re.match(r"^([a-z]+\.(?:vi\.)?)\s*(.+)", line.strip())
        if not match:
            continue
        pos, gloss = match.groups()
        pos = {"a.": "adj.", "vt.vi.": "v.", "pl.": "n."}.get(pos, pos)
        gloss = gloss.replace("...", "…").replace("(", "（").replace(")", "）")
        terms = list(dict.fromkeys(re.split(r"[,，;；]\s*", gloss)))
        gloss = "，".join(terms[:4 if not parts else 2])
        if not parts:
            main = pos
            parts.append(gloss)
        else:
            parts.append(f"{pos} {gloss}")
        if len(parts) == 3:
            break
    if not parts:
        raise ValueError(f"Missing gloss for {word}")
    return main, "；".join(parts)


def build():
    files = {
        "ecdict.csv": "d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc",
        "LICENSE": "f8552dd246f61a4e064569eae6194a01c6b3d63b03bf27c6ca863593c549ed0f",
    }
    for name, fingerprint in files.items():
        if hashlib.sha256((SOURCE / name).read_bytes()).hexdigest() != fingerprint:
            raise ValueError(f"Expected {name} from ECDICT {COMMIT}")
    books = {"cet4": {}, "cet6": {}}
    with (SOURCE / "ecdict.csv").open(encoding="utf-8-sig", newline="") as f:
        for source in csv.DictReader(f):
            tags = books.keys() & set(source["tag"].split())
            if not tags:
                continue
            word = NAMES.get(source["word"], source["word"])
            pos, zh = meaning(word, source["translation"])
            ipa = phonetic(word, source["phonetic"])
            if not re.search(r"[\u4e00-\u9fff]", zh) or not ipa or not pos:
                raise ValueError(f"Incomplete entry for {word}")
            for tag in tags:
                books[tag][word] = [word, zh, ipa, pos]

    for tag, rows in books.items():
        words = sorted(rows, key=str.casefold)
        if len(set(w.casefold() for w in words)) != len(words):
            raise ValueError(f"Duplicate entries in {tag}")
        print(tag, len(words))
        lines = [json.dumps(rows[k], ensure_ascii=False, separators=(",", ":")) for k in words]
        (ROOT / "src" / f"{tag}.json").write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
    notice = f"""词页 · 大学英语四级与六级参考词书

词目及分级来自 ECDICT 基础词库 ecdict.csv 的 cet4 与 cet6 标签。
两本书分别包含 {len(books['cet4']):,} 和 {len(books['cet6']):,} 个词目，均含常用基础词，重叠 {len(books['cet4'].keys() & books['cet6'].keys()):,} 个词目。
分级仅供复习参考，未经官方考试大纲核定，收录顺序按字母排列。
处理包括修正个别拼写，合并重复词头，筛选和改写中文释义，整理词性，规范和补充音标。
音标以英式记法为主。同一拼写可能有多种读音和释义，实际用法请结合语境判断。

来源 https://github.com/skywind3000/ECDICT/tree/{COMMIT}
转换脚本 scripts/cet-build.py

"""
    license_text = (SOURCE / "LICENSE").read_text(encoding="utf-8")
    (ROOT / "public/CET-NOTICES.txt").write_text(notice + license_text.rstrip() + "\n", encoding="utf-8")


if __name__ == "__main__":
    build()
