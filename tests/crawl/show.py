# Usage: python3 tests/crawl/show.py out/menus.json - a short reading of one result file
import json,sys,collections
for f in sys.argv[1:]:
    r=json.load(open(f)); print('==',f,'pressed',r['pressed'],'now',r.get('now'),r.get('seconds'))
    g=collections.OrderedDict()
    for e in r['errors']: g.setdefault((e['kind'],e['msg'],e['stack'][:260]),[]).append(e['at'])
    for k,v in g.items(): print('ERR',k[0],'|',k[1],'|',k[2],'\n    x%d'%len(v),v[:4])
    for k in ('stuck','broken'): 
        for x in r[k]: print(k.upper(),json.dumps(x,ensure_ascii=False)[:330])
    print('NOTHING',len(r['nothing'])); [print('   ',x) for x in r['nothing']]
    [print('DESIGN CHANGED',x) for x in r.get('designChanged',[])]
    print('LOG'); [print('   ',x[:200]) for x in r['log'][:25]]
    print('ODD TOASTS'); [print('   ',t,'|',a[:3]) for t,a in r['toasts'].items() if any(w in t.lower() for w in ('undefined','null','not a','is not','could not',"can't",'cannot','error','failed','unknown'))]
