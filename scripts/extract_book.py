from pathlib import Path
import json
import re
import subprocess

PDF = Path('/home/ubuntu/upload/carisma-mstica-e-espiritualidade.pdf')
OUT = Path(__file__).parents[1] / 'src' / 'data' / 'book.json'
OUT.parent.mkdir(parents=True, exist_ok=True)
raw = subprocess.check_output(['pdftotext', '-layout', '-f', '3', '-l', '24', str(PDF), '-'], text=True)
lines = raw.replace('\r', '').splitlines()


def find_line(pattern, start=0):
    rx = re.compile(pattern, re.I)
    for i in range(start, len(lines)):
        if rx.search(lines[i].strip()):
            return i
    raise ValueError(f'Heading not found: {pattern}')

starts = [
    ('introducao', 'Introdução', find_line(r'^INTRODUÇÃO$')),
    ('unidade', 'Pontos fundamentais para a unidade', find_line(r'^PONTOS FUNDAMENTAIS$')),
    ('carisma', 'Carisma', find_line(r'^CARISMA$')),
    ('mistica', 'Mística', find_line(r'^MÍSTICA$')),
    ('espiritualidade', 'Espiritualidade do Movimento', find_line(r'^ESPIRITUALIDADE$')),
    ('conclusoes', 'Conclusões do presente documento', find_line(r'^CONCLUSÕES DO$')),
]
conclusion_start = starts[-1][2]
references_start = find_line(r'^Bibliografia$', conclusion_start)


def clean_paragraphs(chunk):
    normalized = []
    for raw_line in chunk:
        line = raw_line.strip()
        if not line:
            normalized.append('')
            continue
        if re.match(r'^(?:CME\s*-|–\s*\d+\s*–|—\s*\d+\s*—)', line, re.I):
            continue
        if re.match(r'^\d{1,2}$', line):
            continue
        if '10/01/2023' in line or 'CME - Miolo' in line:
            continue
        if normalized and re.fullmatch(r'\d+\.', normalized[-1]) and re.match(r'^\d+\.\d+\s', line):
            normalized[-1] += line
        elif normalized and normalized[-1] and normalized[-1].endswith('-') and line[:1].islower():
            normalized[-1] = normalized[-1][:-1] + line
        else:
            normalized.append(line)
    joined = []
    for line in normalized:
        if not line:
            if joined and joined[-1] != '':
                joined.append('')
        elif joined and joined[-1] and not line.startswith(('•', '–', '—')):
            if re.match(r'^\d+(?:\.\d+)+\s', line):
                joined.append(line)
            else:
                joined[-1] += ' ' + line
        else:
            joined.append(line)
    raw_paragraphs = [' '.join(p.split()) for p in '\n'.join(joined).split('\n\n') if p.strip()]
    cleaned = [re.sub(r'[ \t]+', ' ', p).strip() for p in raw_paragraphs if p.strip()]
    cleaned = [re.sub(r'\bU ma\b', 'Uma', re.sub(r'(?<!\S)0(?=\s+primeiro documento)', 'O', p)) for p in cleaned]
    return cleaned


def make_readable(paragraphs):
    result = []
    for original in paragraphs:
        # Make section headings and listed points easy to follow with speech synthesis.
        units = re.split(r'(?=(?:\d+\.\d+(?:\.\d+)?\s+|•\s*))', original)
        for unit in units:
            unit = unit.strip()
            if not unit:
                continue
            words = unit.split()
            if len(words) <= 62:
                result.append(unit)
                continue
            sentences = re.split(r'(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ“"0-9])', unit)
            bucket = []
            count = 0
            for sentence in sentences:
                sentence_words = len(sentence.split())
                if bucket and count + sentence_words > 48:
                    result.append(' '.join(bucket))
                    bucket, count = [], 0
                bucket.append(sentence)
                count += sentence_words
            if bucket:
                result.append(' '.join(bucket))
    return result

chapters = []
for n, (slug, title, start) in enumerate(starts):
    stop = starts[n + 1][2] if n + 1 < len(starts) else references_start
    body_start = start + 1
    if slug in ('unidade', 'espiritualidade', 'conclusoes') and body_start < stop:
        expected = {'unidade': 'PARA A UNIDADE', 'espiritualidade': 'DO MOVIMENTO', 'conclusoes': 'PRESENTE DOCUMENTO'}[slug]
        if expected in lines[body_start]:
            body_start += 1
    paragraphs = make_readable(clean_paragraphs(lines[body_start:stop]))
    chapters.append({'id': slug, 'title': title, 'paragraphs': paragraphs})

references = make_readable(clean_paragraphs(lines[references_start:]))
chapters.append({'id': 'referencias', 'title': 'Referências bibliográficas', 'paragraphs': references})

book = {
    'title': 'Carisma, Mística e Espiritualidade',
    'subtitle': 'Documento das Equipes de Nossa Senhora',
    'edition': 'Edição atualizada · 2020',
    'sourceNote': 'Documento de uso interno do Movimento das Equipes de Nossa Senhora. Texto preparado a partir do PDF fornecido pelo usuário.',
    'chapters': chapters,
}
OUT.write_text(json.dumps(book, ensure_ascii=False, indent=2), encoding='utf-8')
word_count = sum(sum(len(p.split()) for p in c['paragraphs']) for c in chapters)
print(f'Wrote {OUT} ({sum(len(c["paragraphs"]) for c in chapters)} paragraphs, {word_count} words)')
for chapter in chapters:
    print(f'{chapter["title"]}: {len(chapter["paragraphs"])} parágrafos, {sum(len(p.split()) for p in chapter["paragraphs"])} palavras')
