#!/usr/bin/env python3
"""Build src/data/vocab.json from the eggrolls JLPT Anki notes export (CC BY-NC 4.0)."""

from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'scripts' / 'raw' / 'notes.csv'
OUT = ROOT / 'src' / 'data' / 'vocab.json'

KATA = 'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶー'
HIRA = 'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖー'
TO_HIRA = str.maketrans(KATA, HIRA)

POS_MAP = {
    '名': '名',
    '代': '代',
    '動': '动',
    '他動': '动',
    '自動': '动',
    '他動1': '动',
    '他動2': '动',
    '他動3': '动',
    '自動1': '动',
    '自動2': '动',
    '自動3': '动',
    'い形': 'い形',
    'な形': 'な形',
    '形': '形',
    '副': '副',
    '連体': '连体',
    '接': '接',
    '接尾': '接尾',
    '接頭': '接头',
    '感': '感',
    '助': '助',
    '助動': '助动',
    '表現': '表达',
    '句': '句',
}

DAILY = [
    ('おはよう', 'おはよう', '感', '早上好', '「おはよう」と言う。', '说「早上好」。'),
    ('おはようございます', 'おはようございます', '感', '早上好（礼貌）', '先生に「おはようございます」と言う。', '对老师说早上好。'),
    ('こんにちは', 'こんにちは', '感', '你好（白天）', '「こんにちは」と言う。', '白天打招呼。'),
    ('こんばんは', 'こんばんは', '感', '晚上好', '「こんばんは」と言う。', '晚上打招呼。'),
    ('さようなら', 'さようなら', '感', '再见', '「さようなら」と言う。', '说再见。'),
    ('じゃあね', 'じゃあね', '感', '再见（随意）', '友達に「じゃあね」と言う。', '跟朋友说再见。'),
    ('ありがとう', 'ありがとう', '感', '谢谢', '「ありがとう」と言う。', '说谢谢。'),
    ('ありがとうございます', 'ありがとうございます', '感', '谢谢（礼貌）', '「ありがとうございます」と言う。', '礼貌地说谢谢。'),
    ('どういたしまして', 'どういたしまして', '感', '不客气', '「どういたしまして」と答える。', '回答不客气。'),
    ('すみません', 'すみません', '感', '对不起；劳驾', '「すみません」と言う。', '道歉或叫人时说。'),
    ('ごめんなさい', 'ごめんなさい', '感', '对不起', '「ごめんなさい」と言う。', '道歉。'),
    ('お願いします', 'おねがいします', '动', '拜托了', '「お願いします」と言う。', '请求或点餐时说。'),
    ('ください', 'ください', '动', '请给我', '水をください。', '请给我水。'),
    ('はい', 'はい', '感', '是的；好的', '「はい」と答える。', '回答是。'),
    ('いいえ', 'いいえ', '感', '不是；不用', '「いいえ」と答える。', '回答不是。'),
    ('大丈夫', 'だいじょうぶ', 'な形', '没关系；没事', '大丈夫です。', '没关系。'),
    ('いくら', 'いくら', '代', '多少钱', 'これはいくらですか。', '这个多少钱？'),
    ('どこ', 'どこ', '代', '哪里', '駅はどこですか。', '车站在哪里？'),
    ('いつ', 'いつ', '代', '什么时候', 'いつ行きますか。', '什么时候去？'),
    ('何', 'なに', '代', '什么', 'これは何ですか。', '这是什么？'),
    ('誰', 'だれ', '代', '谁', 'あの人は誰ですか。', '那个人是谁？'),
    ('これ', 'これ', '代', '这个', 'これは水です。', '这是水。'),
    ('それ', 'それ', '代', '那个', 'それは本です。', '那是书。'),
    ('あれ', 'あれ', '代', '那边那个', 'あれは何ですか。', '那是什么？'),
    ('美味しい', 'おいしい', 'い形', '好吃的', 'この店は美味しい。', '这家店很好吃。'),
    ('辛い', 'からい', 'い形', '辣的', 'この料理は辛い。', '这道菜很辣。'),
    ('甘い', 'あまい', 'い形', '甜的', 'このケーキは甘い。', '这个蛋糕很甜。'),
    ('高い', 'たかい', 'い形', '贵的；高的', 'この店は高い。', '这家店很贵。'),
    ('安い', 'やすい', 'い形', '便宜的', 'ここは安い。', '这里便宜。'),
    ('近い', 'ちかい', 'い形', '近的', '駅は近いです。', '车站很近。'),
    ('遠い', 'とおい', 'い形', '远的', '家は遠いです。', '家很远。'),
    ('駅', 'えき', '名', '车站', '駅で待ちます。', '在车站等。'),
    ('電車', 'でんしゃ', '名', '电车', '電車に乗ります。', '坐电车。'),
    ('地下鉄', 'ちかてつ', '名', '地铁', '地下鉄で行きます。', '坐地铁去。'),
    ('バス', 'ばす', '名', '公交', 'バスに乗ります。', '坐公交。'),
    ('タクシー', 'たくしー', '名', '出租车', 'タクシーを呼びます。', '叫出租车。'),
    ('空港', 'くうこう', '名', '机场', '空港へ行きます。', '去机场。'),
    ('ホテル', 'ほてる', '名', '酒店', 'ホテルに泊まります。', '住酒店。'),
    ('予約', 'よやく', '名', '预约', '席を予約する。', '预约座位。'),
    ('会計', 'かいけい', '名', '结账', '会計をお願いします。', '请结账。'),
    ('おすすめ', 'おすすめ', '名', '推荐', 'おすすめは何ですか。', '有什么推荐？'),
    ('メニュー', 'めにゅー', '名', '菜单', 'メニューをください。', '请给我菜单。'),
    ('水', 'みず', '名', '水', '水をください。', '请给我水。'),
    ('お茶', 'おちゃ', '名', '茶', 'お茶をください。', '请给我茶。'),
    ('ビール', 'びーる', '名', '啤酒', 'ビールをください。', '请给我啤酒。'),
    ('店員', 'てんいん', '名', '店员', '店員を呼びます。', '叫店员。'),
    ('トイレ', 'といれ', '名', '厕所', 'トイレはどこですか。', '厕所在哪里？'),
    ('右', 'みぎ', '名', '右边', '右に曲がってください。', '请向右转。'),
    ('左', 'ひだり', '名', '左边', '左にあります。', '在左边。'),
    ('まっすぐ', 'まっすぐ', '副', '直走', 'まっすぐ行ってください。', '请直走。'),
    ('切符', 'きっぷ', '名', '票', '切符を買います。', '买票。'),
    ('地図', 'ちず', '名', '地图', '地図を見ます。', '看地图。'),
    ('写真', 'しゃしん', '名', '照片', '写真を撮ってもいいですか。', '可以拍照吗？'),
    ('助けて', 'たすけて', '动', '救命；帮忙', '「助けて」と言う。', '求助时说。'),
    ('わかりました', 'わかりました', '动', '明白了', '「わかりました」と言う。', '表示听懂了。'),
    ('もう一度', 'もういちど', '副', '再一次', 'もう一度お願いします。', '请再说一次。'),
    ('ゆっくり', 'ゆっくり', '副', '慢慢地', 'ゆっくり話してください。', '请慢慢说。'),
    ('日本語', 'にほんご', '名', '日语', '日本語が少しわかります。', '我会一点日语。'),
    ('英語', 'えいご', '名', '英语', '英語で話してもいいですか。', '可以用英语说吗？'),
    ('中国語', 'ちゅうごくご', '名', '中文', '中国語が話せます。', '会说中文。'),
]


def map_pos(raw: str) -> str:
    raw = (raw or '').strip()
    if not raw:
        return '名'
    if raw in POS_MAP:
        return POS_MAP[raw]
    for key, val in POS_MAP.items():
        if raw.startswith(key):
            return val
    if '動' in raw:
        return '动'
    if '形' in raw:
        return 'い形' if 'い' in raw else 'な形'
    return raw[:4]


def strip_html(value: str) -> str:
    value = re.sub(r'<[^>]+>', '', value or '')
    return html.unescape(value).strip()


def clean_reading(word: str, reading: str, sound: str) -> str | None:
    reading = (reading or '').strip()
    if re.fullmatch(r'[\u3040-\u309fー]+', reading):
        return reading
    if re.fullmatch(r'[\u30a0-\u30ffー]+', reading):
        return reading.translate(TO_HIRA)
    if re.fullmatch(r'[\u3040-\u309f\u30a0-\u30ffー〜~]+', reading):
        return reading.replace('〜', '').replace('~', '').translate(TO_HIRA)
    match = re.match(r'\[sound:([^_\]]+)_([^_\]]+)_', sound or '')
    if match:
        cand = match.group(2).replace('＼', '').replace('━', '')
        if re.fullmatch(r'[\u30a0-\u30ffー]+', cand):
            return cand.translate(TO_HIRA)
        if re.fullmatch(r'[\u3040-\u309fー]+', cand):
            return cand
    if re.fullmatch(r'[\u3040-\u309f\u30a0-\u30ffー]+', word):
        return word.translate(TO_HIRA)
    return None


def highlight_token(word: str) -> str:
    return word.replace('〜', '').replace('~', '').strip()


def load_rows() -> list[list[str]]:
    if not RAW.exists():
        raise SystemExit(f'missing {RAW}; download deck-source/notes.csv first')
    lines = RAW.read_text(encoding='utf-8').splitlines()
    index = 0
    while lines[index].startswith('#'):
        index += 1
    return [line.split('\t') for line in lines[index:]]


def main() -> None:
    rows = load_rows()
    level_map = {
        '::1-N5': 'n5',
        '::2-N4': 'n4',
        '::3-N3': 'n3',
        '::4-N2': 'n2',
        '::5-N1': 'n1',
    }
    out: list[dict] = []
    seen: set[str] = set()

    for row in rows:
        book = next((val for key, val in level_map.items() if key in row[1]), None)
        if not book:
            continue
        word = row[3].strip()
        if not word:
            continue
        reading = clean_reading(word, row[6], row[10])
        if not reading or not re.fullmatch(r'[\u3040-\u309fー]+', reading):
            continue
        definition = strip_html(row[7])
        if not definition:
            continue
        uid = row[2].strip() or f'{book}-{word}-{reading}-{len(out)}'
        word_id = f'{book}-{uid}'
        if word_id in seen:
            continue
        seen.add(word_id)

        token = highlight_token(word)
        examples = []
        for jp_i, zh_i in ((12, 14), (18, 20)):
            if len(row) <= max(jp_i, zh_i):
                continue
            example_jp = strip_html(row[jp_i])
            example_zh = strip_html(row[zh_i])
            if example_jp and token and token in example_jp:
                examples.append({'jp': example_jp, 'zh': example_zh or definition})

        out.append(
            {
                'id': word_id,
                'bookId': book,
                'word': word,
                'reading': reading,
                'senses': [{'pos': map_pos(row[5]), 'def': definition}],
                'examples': examples,
                'tip': '',
                'synonyms': [],
            }
        )

    for idx, (word, reading, pos, definition, jp, zh) in enumerate(DAILY):
        out.append(
            {
                'id': f'daily-{idx}-{reading}',
                'bookId': 'daily',
                'word': word,
                'reading': reading,
                'senses': [{'pos': pos, 'def': definition}],
                'examples': [{'jp': jp, 'zh': zh}],
                'tip': '',
                'synonyms': [],
            }
        )

    order = {'n5': 0, 'n4': 1, 'n3': 2, 'n2': 3, 'n1': 4, 'daily': 5}
    buckets: dict[str, list[dict]] = {'n5': [], 'n4': [], 'n3': [], 'n2': [], 'n1': [], 'daily': []}
    for item in out:
        buckets.setdefault(item['bookId'], []).append(item)
    ordered = [item for key in sorted(buckets, key=lambda book: order.get(book, 9)) for item in buckets[key]]

    OUT.write_text(json.dumps(ordered, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    counts = {key: len(value) for key, value in buckets.items()}
    print(counts)
    print(f'wrote {OUT}')


if __name__ == '__main__':
    main()
