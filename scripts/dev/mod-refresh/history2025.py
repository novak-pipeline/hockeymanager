"""Adds the 2025-26 season to careerHistory in the real-roster mod (one row a club, regular season, all leagues).

    python history2025.py <database.json in> <folder of landing files> <database.json out>

The landing files come from the public NHL player pages, numbers only, and stay outside the repo. A man is matched on
his birth date (kept in faceId) AND his name; a doubtful match is left out. Running it twice changes nothing.
"""
import collections, difflib, glob, json, re, sys, unicodedata

SRC, LAND, OUT = sys.argv[1:4]
SEASON, YEAR = 20252026, 2025
LEAGUE = {
    'NHL': 'National Hockey League', 'AHL': 'American Hockey League', 'NCAA': 'National Collegiate Athletic Association',
    'OHL': 'Ontario Hockey League', 'WHL': 'Western Hockey League', 'QMJHL': 'Québec Maritimes Junior Hockey League',
    'KHL': 'Kontinental Hockey League', 'ECHL': 'ECHL', 'SHL': 'Swedish Hockey League', 'VHL': 'Russian Vysshaya Hokkeinaya Liga',
    'MHL': 'Russian Molodyozhnaya Hokkeinaya Liga', 'Liiga': 'Finnish Liiga', 'USHL': 'United States Hockey League',
    'U20 Nationell': 'Swedish U20 Nationell', 'HockeyAllsvenskan': 'Swedish HockeyAllsvenskan', 'U20 SM-sarja': 'Finnish U20 SM-sarja',
    'NL': 'Swiss National League', 'Czechia': 'Czech Tipsport Extraliga', 'Mestis': 'Finnish Mestis', 'HockeyEttan': 'Swedish HockeyEttan',
    'NTDP': 'US National Team Development Program', 'SL': 'Swiss League', 'BCHL': 'British Columbia Hockey League', 'DEL': 'Deutsche Eishockey Liga', 'U18 Region': 'Swedish U18 Regional', 'Russia U18': 'Russia U18',
}
plain = lambda s: re.sub('[^a-z ]', '', unicodedata.normalize('NFKD', s.replace('ø', 'o').replace('æ', 'ae').replace('ł', 'l')).encode('ascii', 'ignore').decode().lower())
like = lambda a, b: difflib.SequenceMatcher(None, a, b).ratio()

db = json.load(open(SRC, encoding='utf8'))
men = []
def walk(o, at=''):
    if isinstance(o, dict):
        if 'position' in o and 'faceId' in o and '/staff' not in at: men.append(o)
        else:
            for k, v in o.items(): walk(v, at + '/' + k)
    elif isinstance(o, list):
        for v in o: walk(v, at)
walk(db)
born = collections.defaultdict(list)
for m in men:
    b = re.search(r'_(\d+)_(\d+)_(\d{4})$', m['faceId'])
    if b: born[(int(b[3]), int(b[2]), int(b[1]))].append(m)

known = collections.defaultdict(collections.Counter)     # how the mod already spells each club, by league
for m in men:
    for h in m.get('careerHistory') or []:
        if h['year'] >= 2022: known[h['league']][h['club']] += 1
ALIAS = {
    'HIFK': 'Helsingin IFK', 'TPS': 'Turun Palloseura', 'HPK': 'Hämeenlinnan Pallokerho', 'TPS U20': 'Turun Palloseura U20', 'SCL Tigers': 'SC Langnau Tigers',
    'UMass': 'University of Massachusetts-Amherst Minutemen', 'Miami Univ. (Ohio)': 'Miami University of Ohio Redhawks', 'Penn State Univ.': 'Pennsylvania State University Nittany Lions',
    'Michigan Tech': 'Michigan Technological University Huskies', 'Univ. of Minnesota': 'University of Minnesota Golden Gophers', 'Univ. of Michigan': 'University of Michigan Wolverines',
    'KeuPa HT': 'KeuPa HT Keuruu', 'Torpedo-Gorky NN': 'Torpedo-Gorky Nizhny Novgorod', 'Bílí Tygři Liberec': 'Bílí Tygri Liberec', 'Växjö Lakers HC': 'Växjö Lakers Hockey',
}
words = lambda t: {w for w in re.split('[^a-z0-9]+', plain(t.replace('-', ' '))) if w} - {'univ', 'university', 'of'}
def club(league, name):
    for enc in ('cp1252', 'latin1'):                      # some names arrive encoded twice
        try: name = name.encode(enc).decode('utf8'); break
        except UnicodeError: pass
    name = ALIAS.get(name, name)
    if name in known[league]: return name
    w = words(name)
    fit = sorted((c for c in known[league] if w and w <= words(c) and ('Univ' not in name or 'University' in c) and ('U20' in c) == ('U20' in name)), key=len)
    if fit: used[f'{name} -> {fit[0]}'] += 1; return fit[0]
    unknown[(league, name)] += 1
    return name
NOT_HIM = {'Ryan MacPherson 2005-03-02'}                  # same birthday and surname, another man
ALSO = {'Teddy Blueger': 'Teodors Blugers'}
used = collections.Counter()
unknown, skipped, tally, nomatch, loose = collections.Counter(), collections.Counter(), collections.Counter(), [], []

for f in sorted(glob.glob(LAND + '/*.json')):
    p = json.load(open(f, encoding='utf8'))
    rows = [s for s in p['seasons'] if s['y'] == SEASON and s['type'] == 2 and s['gp'] > 0]
    if not rows or not p.get('bd'): continue
    if f"{p['first']} {p['last']} {p['bd']}" in NOT_HIM: continue
    first, last = plain(p['first']), plain(p['last'])
    if f"{p['first']} {p['last']}" in ALSO: first, last = plain(ALSO[f"{p['first']} {p['last']}"]).split(' ', 1)
    scored = []
    for m in born[tuple(map(int, p['bd'].split('-')))]:
        name = plain(m['name']).split(' ', 1); mf, ml = name[0], name[-1]
        same_last, same_first = like(last, ml), max(like(first, mf), 1.0 if first[:3] == mf[:3] else 0)
        if same_last >= 0.7 and (same_last > 0.95 or same_first >= 0.6): scored.append((same_last + same_first, m))
    scored.sort(key=lambda t: -t[0])
    if not scored or (len(scored) > 1 and scored[0][0] - scored[1][0] < 0.3): nomatch.append(f"{p['first']} {p['last']} {p['bd']} {rows[0]['lg']}"); continue
    m = scored[0][1]
    if plain(m['name']) != first + ' ' + last: loose.append(f"{p['first']} {p['last']} = {m['name']}")
    goalie, new = m['position'] == 'G', []
    for s in rows:
        lg = LEAGUE.get(s['lg'])
        if not lg: skipped[s['lg']] += 1; continue
        mins = 0
        if goalie and s.get('toi'): a, _, b = s['toi'].partition(':'); mins = round(int(a.replace(',', '')) + int(b or 0) / 60)
        ga = s['ga'] or 0
        new.append({'year': YEAR, 'club': club(lg, s['team']), 'league': lg, 'gp': s['gp'], 'g': s['g'], 'a': s['a'], 'pim': s['pim'], 'plusMinus': s['pm'] or 0,
                    'mins': mins, 'ga': ga if goalie else 0, 'so': s['so'] or 0, 'w': s['w'] or 0, 'l': s['l'] or 0, 'otl': s['otl'] or 0,
                    'saves': max(0, (s['sa'] or 0) - ga) if goalie else 0})
        tally[lg] += 1
    if not new: continue
    old = [h for h in m.get('careerHistory') or [] if h['year'] != YEAR]
    order = list(LEAGUE.values())
    new.sort(key=lambda h: order.index(h['league']))
    m['careerHistory'] = new + old
json.dump(db, open(OUT, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print('rows', dict(tally.most_common())); print('left out (cups, national teams)', dict(skipped))
print('clubs matched', sorted(used)); print('clubs the mod spells no way', dict(unknown)); print('not in the mod', len(nomatch), nomatch[:60]); print('matched on a different spelling', len(loose), loose)
