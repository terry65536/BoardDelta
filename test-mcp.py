"""MCP integration with a short-lived local process. No web listener or model."""
import asyncio, json, tempfile
from pathlib import Path
from importlib.metadata import version
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

BASE = Path(__file__).resolve().parent
samples = BASE / 'samples'

async def session(args, probe):
    launch=StdioServerParameters(command='node',args=[str(BASE/'mcp.js'),*list(map(str,args))])
    async with stdio_client(launch) as (reader,writer):
        async with ClientSession(reader,writer) as client:
            handshake=await client.initialize()
            assert handshake.serverInfo.name=='boarddelta'
            await client.send_ping()
            tools=(await client.list_tools()).tools
            if args[0]=='--joint':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_joint'}
            elif args[0]=='--pool':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_pool'}
            elif args[0]=='--cutover':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_cutover'}
            elif args[0]=='--final-count':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_final_count'}
            elif args[0]=='--exchange':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_exchange'}
            elif args[0]=='--compare-replay':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_compare_replay'}
            elif args[0]=='--replay':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_replay'}
            elif args[0]=='--rescue':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_rescue'}
            elif args[0]=='--correct':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_correct'}
            elif args[0]=='--reconcile':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_reconcile'}
            elif args[0]=='--transfer':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_transfer'}
            elif args[0]=='--dispatch':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_dispatch'}
            elif args[0]=='--queue':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_queue'}
            elif args[0]=='--handoff':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_handoff'}
            elif args[0]=='--recover':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_recover'}
            elif args[0]=='--receipt':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_receipt'}
            elif args[0]=='--kit':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_kit'}
            elif args[0]=='--stock':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_stock'}
            elif args[0]=='--draft':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_draft'}
            elif args[0]=='--recheck':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_recheck'}
            elif args[0]=='--bom':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_bom'}
            elif args[0]=='--variants':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_variants'}
            elif args[0]=='--cross':
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_cross'}
            else:
                assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_changes','boarddelta_pin','boarddelta_layout','boarddelta_routes','boarddelta_pours','boarddelta_records','boarddelta_footprints'}
            assert all(t.annotations.readOnlyHint and not t.annotations.openWorldHint for t in tools)
            async def call(tool,fail=False,**data):
                reply=await client.call_tool('boarddelta_'+tool,arguments=data)
                assert reply.isError==fail,reply
                if fail:
                    assert reply.structuredContent is None
                    return reply.content[0].text
                assert reply.structuredContent==json.loads(reply.content[0].text)
                return reply.structuredContent
            await probe(call)
            print('ok',probe.__name__,handshake.protocolVersion)

async def demo(call):
    summary=await call('summary')
    assert summary['status']=='review'
    assert summary['impact']['affectedPins']==5
    assert summary['totals']==dict(affected=5,approved=1,pending=1,warnings=0,missing=0)
    assert (await call('changes'))['items'][0]['label']=='J1.3'
    assert (await call('changes',group='approved'))['items'][0]['label']=='R1 · Value'
    for rel,side,names in [('lost','before',['R1.2','U1.3']),('gained','after',['J1.2','U1.1'])]:
        ids=[]
        for start in [0,1]:
            res=await call('pin',ref='J1',pad='3',relation=rel,limit=1,offset=start)
            item=res['peers'][0][side]
            ids.append(item['ref']+'.'+item['pad'])
            assert res['nextOffset']==(1 if start==0 else None)
        assert sorted(ids)==names
    assert (await call('pin',ref='U1',pad='1',relation='kept'))['total']==1
    assert len((await call('changes',group='affected',offset=3,limit=3))['items'])==2
    for tool,params in [('summary',{'path':'not-allowed'}),('changes',{'group':'other'}),
                        ('pin',{'ref':'U8','pad':'1'}),('pin',{'ref':'J1','pad':3}),
                        ('changes',{'limit':51}),('pin',{})]:
        await call(tool,True,**params)
    assert await call('summary')==summary

async def locked(call):
    first=await call('summary')
    assert first['status']=='match' and first['totals']['approved']==1
    target.write_bytes((samples/'extra.epcb2').read_bytes())
    assert await call('summary')==first

async def unchanged_except_name(call):
    assert (await call('summary'))['impact']['affectedPins']==0
    assert (await call('changes'))['items'][0]['kind']=='net_name'
    result=await call('pin',ref='J1',pad='3',relation='kept')
    assert result['total']==2 and result['pin']['after']['net']=='I2C_D'

async def missing(call):
    assert (await call('changes',group='missing'))['total']==1
    assert (await call('pin',ref='J1',pad='3'))['pin']['after'] is None

async def placement(call):
    summary=await call('summary')
    assert summary['layout']['changed']==3 and summary['impact']['affectedPins']==0
    assert summary['totals']['pending']==2
    page=await call('layout',limit=1)
    assert page['total']==3 and page['nextOffset']==1
    assert page['items'][0]['move']['distanceMm']==2.54
    assert (await call('layout',ref='U1',side='head'))['items'][0]['turn']==90
    assert (await call('layout',ref='R2'))['items'][0]['layerChanged']
    assert (await call('layout',scope='all',offset=19))['total']==20
    for bad in [dict(anchor='ZZ'),dict(ref='P0'),dict(side='other'),dict(path='extra'),dict(limit=51)]:
        await call('layout',True,**bad)

async def anchored(call):
    q=await call('layout',anchor='C1',limit=50)
    assert len(q['items'])==20
    assert [(p['before']['ref'],p['relative']['dx']) for p in q['items'] if p['relative']['distance']>0]==[('J1',30)]
    assert (await call('summary'))['totals']['pending']==20

async def routes(call):
    r=await call('summary')
    assert r['routes']['changed']==3 and r['totals']['pending']==2
    assert r['impact']['affectedPins']==0 and r['layout']['changed']==0
    assert (await call('routes',net='VCC',scope='narrowed',layer=1))['items'][0]['length']==240
    assert (await call('routes',limit=1))['nextOffset']==1
    assert (await call('routes',offset=1,limit=1))['items'][0]['net']=='SDA'
    assert (await call('routes',net='GND',scope='all'))['total']==5
    assert (await call('routes',layer=2))['total']==0
    for bad in [dict(layer=0),dict(scope='other'),dict(net=' '),dict(file='other')]:
        await call('routes',True,**bad)

async def segmented(call):
    assert (await call('summary'))['status']=='match'
    assert (await call('routes'))['total']==0
    assert (await call('routes',scope='all'))['total']==20

async def pours(call):
    r=await call('summary')
    assert r['pours']['changed']==3 and r['pours']['both']==1
    page=await call('pours',limit=1)
    assert page['nextOffset']==1 and page['items'][0]['id']=='za'
    assert (await call('pours',net='VCC'))['items'][0]['fillDiff']['path']=='/pourFill/0/path/0/3'
    assert (await call('pours',scope='fill'))['total']==2
    assert (await call('pours',scope='definition'))['total']==2
    assert (await call('pours',id='zc'))['items'][0]['kind']=='both'
    for params in [dict(scope='fake'),dict(id=' '),dict(limit=51),dict(path='other')]:
        await call('pours',True,**params)

async def orphan(call):
    assert (await call('summary'))['pours']['orphans']==1
    assert (await call('pours',scope='orphan'))['items'][0]['id']=='za'
    assert (await call('pours',scope='all'))['total']==3

async def records(call):
    assert (await call('summary'))['records']['fields']==10
    assert (await call('records',scope='inventory'))['total']==9
    assert (await call('records',type='PAD'))['items'][0]['index']==3
    assert (await call('records',group='shape'))['total']==4
    assert (await call('records',index=0,limit=1))['nextOffset']==1
    assert (await call('records',index=0,offset=1))['items'][0]['path'].endswith('/stroMin')
    assert (await call('records',index=6))['items'][0]['before']=='false'
    for bad in [dict(index=99),dict(limit=51),dict(scope='bogus'),dict(path='other'),dict(index=1,group='rules')]:
        await call('records',True,**bad)

async def confirmed_rule(call):
    assert (await call('records',scope='pending'))['total']==6
    assert (await call('records',index=0))['approved']

async def footprints(call):
    assert (await call('summary'))['footprints']['affectedComponents']==6
    assert (await call('footprints',scope='inventory'))['total']==2
    assert (await call('footprints',ref='J1'))['total']==1
    assert (await call('footprints',scope='fields',index=0,offset=1))['items'][0]['path']=='/defaultPad/width'
    assert (await call('footprints',scope='refs',index=0,limit=1))['nextOffset']==1
    assert (await call('footprints',scope='refs',index=0,ref='U4'))['items'][0]['after']['signal']['net']=='IN4'
    for bad in [dict(scope='refs'),dict(index=-1),dict(scope='fields',index=9),dict(file='bad')]:
        await call('footprints',True,**bad)

async def missing_pad(call):
    assert (await call('summary'))['footprints']['issues']==4
    assert (await call('footprints',scope='issues',ref='U3'))['items'][0]['code']=='missing_pad'

async def cross(call):
    r=await call('summary')
    assert r['coverage']['complete'] and r['summary']['review']==4
    assert (await call('cross',ref='U5'))['items'][0]['ref']=='U2'
    assert (await call('cross',scope='all',offset=9))['items'][0]['kind']=='excluded'
    assert (await call('cross',index=0))['item']['left']['fields']['Value']['source']=='DEVICE'
    assert (await call('cross',limit=2))['nextOffset']==2
    for bad in [dict(path='other'),dict(scope='other'),dict(index=100),dict(limit=51),dict(index=0,ref='C1')]:
        await call('cross',True,**bad)

async def partial(call):
    assert (await call('summary'))['status']=='partial'
    assert (await call('cross',scope='pcbOnly'))['total']==0
    assert (await call('cross',scope='uncovered'))['total']==4

async def variants(call):
    stats=await call('summary')
    assert stats['summary']['variants']==2 and stats['baseline']['status']=='match'
    assert (await call('variants',scope='inventory',limit=1))['nextOffset']==1
    assert (await call('variants',scope='conflict'))['items'][0]['ref']=='C1'
    assert (await call('variants',index=0))['item']['requested']=='mcu-v2'
    assert (await call('variants',scope='changes',ref='R1'))['total']==2
    assert (await call('variants',scope='changes',variant='v-port',ref='R1'))['total']==1
    assert [x['net'] for x in (await call('variants',scope='delta',variant='v-port'))['items']]==[-2,2]
    for bad in [dict(path='other'),dict(scope='other'),dict(index=999),dict(limit=51),dict(variant='unknown'),dict(index=0,ref='C1')]:
        await call('variants',True,**bad)

async def collision(call):
    assert (await call('summary'))['status']=='review'
    assert (await call('variants',scope='blocked'))['total']==2
    assert (await call('variants',scope='delta'))['total']==0

async def bom(call):
    s=await call('summary')
    assert s['summary']['quantityRows']==1 and s['summary']['counts']['duplicate']==1
    assert (await call('bom',scope='rows',offset=2,limit=1))['items'][0]['unique']==3
    assert (await call('bom',ref='C1'))['items'][0]['kind']=='part'
    assert (await call('bom',index=0))['project'][0]['fields']['sku']['value']=='C-0421'
    assert (await call('bom',scope='duplicate'))['items'][0]['lines']==[3,7]
    for bad in [dict(path='other'),dict(limit=51),dict(index=200),dict(index=0,ref='C1'),dict(scope='rows',ref='C1')]:
        await call('bom',True,**bad)

async def bom_locations(call):
    s=await call('summary')
    assert s['positions']['top']==6 and s['positions']['bottom']==2
    assert s['positions']['unplacedReview']==1
    assert (await call('bom',scope='bottom',limit=1))['nextOffset']==1
    assert (await call('bom',scope='top',ref='C1'))['items'][0]['source']['line']==15
    assert (await call('bom',scope='unplaced',ref='R8'))['items'][0]['reason']=='noProject'
    detail=await call('bom',index=0)
    assert detail['nearby'][0]['ref']=='U1' and detail['location']['xMm']==9.144
    assert detail['records'][0]['addresses']['sku']=='D6'
    assert 'body' not in detail['location'] and 'body' not in detail['location']['source']
    await call('bom',True,scope='bottom',index=0)

async def joint_limited(call):
    m=await call('summary')
    assert m['status']=='review' and m['summary']['next']==3 and m['summary']['minimum']==2
    assert (await call('joint',scope='choices',sku='R-4700'))['items'][0]['add']==[['R-4700',2]]
    assert (await call('joint',scope='rows',lot='B',sku='R-4700'))['items'][0]['give']==1
    assert (await call('joint',limit=2))['nextOffset']==2
    await call('joint',True,lot='unknown')
    await call('joint',True,lot='B',scope='choices')
    await call('joint',True,apply=True)

async def joint_saved(call):
    m=await call('summary')
    assert m['summary']['sourceStatus']=='review' and not m['summary']['met']
    assert (await call('joint',scope='materials',sku='R-2100'))['items'][0]['left']==5
    assert (await call('joint',scope='blocked'))['total']==0

async def pool_limit(call):
    m=await call('summary')
    assert m['status']=='review' and m['summary']['next']==3 and m['summary']['upgrade']['gap']==2
    assert (await call('pool',scope='assigned'))['items'][0]['lot']=='B'
    assert (await call('pool',scope='curve',limit=2))['nextOffset']==2
    await call('pool',True,lot='unknown')
    await call('pool',True,lot='B',scope='curve')
    await call('pool',True,apply=True)

async def pool_saved(call):
    m=await call('summary')
    assert m['summary']['sourceStatus']=='review' and m['summary']['spent']==1
    assert (await call('pool',lot='B'))['items'][0]['give']==1
    assert (await call('pool',scope='blocked'))['total']==0

async def cutover_all(call):
    s=await call('summary')
    assert s['summary']['max']==2 and s['summary']['missing']==3
    assert (await call('cutover',scope='changes',ref='R3'))['items'][0]['next']=='R-4700'
    assert (await call('cutover',scope='gaps',lot='D'))['items'][0]['missing']==2
    assert (await call('cutover',scope='extra',sku='R-4700',limit=2))['nextOffset']==2
    await call('cutover',True,lot='unknown')
    await call('cutover',True,apply=True)
async def cutover_split(call):
    m=await call('summary')
    assert m['summary']['feasible'] and m['summary']['sourceStatus']=='review'
    assert (await call('cutover',scope='lots',lot='D'))['items'][0]['next']==0
    assert (await call('cutover',scope='materials',sku='R-4700'))['items'][0]['need']==4
    assert (await call('cutover'))['total']==0

async def final_empty(call):
    m=await call('summary')
    assert m['status']=='pending' and m['summary']['pending']==25 and m['summary']['boards'] is None
    assert (await call('final_count',scope='pending',limit=4))['nextOffset']==4
    await call('final_count',True,scope='bins',lot='A')
    await call('final_count',True,apply=True)
async def final_short(call):
    m=await call('summary')
    assert m['status']=='review' and m['summary']['boards']==3 and m['summary']['offsetLines']==1
    assert (await call('final_count',scope='gaps',lot='B'))['items'][0]['missing']==1
    assert (await call('final_count',scope='bins',line=7))['items'][0]['cancelled']==1
    assert (await call('final_count',scope='steps',lot='B'))['total']==2
    await call('final_count',True,scope='lots',line=7)

async def exchange_blank(call):
    m=await call('summary')
    assert m['status']=='pending' and m['summary']['sent'] is None and m['ticket']=='YJ-32'
    assert (await call('exchange',state='pending',lot='B',limit=1))['nextOffset']==1
    await call('exchange',True,scope='materials',state='pending')
    await call('exchange',True,write=True)
async def exchange_offset(call):
    m=await call('summary')
    assert m['status']=='review' and m['summary']['offset'] and m['summary']['net']==0
    assert (await call('exchange',scope='materials',sku='P-8812'))['items'][0]['gross']==2
    assert [t['delta'] for t in (await call('exchange',line=7,state='unequal'))['items']]==[-1,1]
    await call('exchange',True,state='other')

async def pair_stock(call):
    m=await call('summary')
    assert m['summary']['reason']=='stock' and m['left']['boards'] is None and m['right']['boards']==4
    assert (await call('compare_replay',kind='reserve',line=7))['items'][0]['before']==0
    assert (await call('compare_replay',scope='cross',limit=2))['nextOffset']==2
    assert (await call('compare_replay',scope='steps',lot='B'))['items'][0]['after']==1
    await call('compare_replay',True,scope='cross',lot='B')
    await call('compare_replay',True,apply=True)
async def pair_counts(call):
    assert (await call('summary'))['summary']['reason']=='observations'
    assert (await call('compare_replay',scope='cross'))['total']==0
    assert (await call('compare_replay',kind='count',sku='P-8812'))['total']==2
    assert (await call('compare_replay',scope='steps',lot='A'))['items'][0]['delta']==1
    await call('compare_replay',True,scope='lots',kind='cap')

async def replay_ready(call):
    m=await call('summary')
    assert [x['boards'] for x in m['stages']]==[1,3,3,3,4] and m['summary']['remaining']==1
    assert (await call('replay',scope='lots',lot='D'))['items'][0]['projected']==1
    assert (await call('replay',scope='remaining',line=7))['items'][0]['lot']=='D'
    assert (await call('replay',scope='differences'))['total']==2
    assert (await call('replay',scope='steps',phase='rescue'))['items'][0]['to']=='B'
    assert (await call('replay',scope='stock',line=7))['items'][0]['used']==1
    assert (await call('replay',limit=5))['nextOffset']==5
    await call('replay',True,scope='stock',lot='D')
    await call('replay',True,scope='lots',phase='rescue')
    await call('replay',True,run=True)

async def replay_short(call):
    m=await call('summary')
    assert m['status']=='short' and m['summary']['projected'] is None
    assert (await call('replay',scope='steps',phase='rescue'))['total']==0

async def rescue_pending(call):
    m=await call('summary')
    assert m['status']=='check' and m['summary']['bestMissing']==0 and m['summary']['withdrawn'] is None
    assert (await call('rescue',line=7))['items'][0]['checked'] is None
    assert (await call('rescue',scope='steps'))['total']==0
    await call('rescue',True,scope='lots',line=7)
    await call('rescue',True,apply=True)

async def rescue_zero(call):
    assert (await call('summary'))['status']=='short'
    assert (await call('rescue',scope='materials',sku='P-8812'))['items'][0]['bestMissing']==1
    assert (await call('rescue',scope='steps'))['items']==[]

async def rescue_checked(call):
    s=(await call('summary'))['summary']
    assert s['projected']==4 and s['withdrawn']==1 and s['transferred']==0 and s['remaining']==1
    step=(await call('rescue',scope='steps',lot='B',line=7))['items'][0]
    assert (step['kind'],step['from'],step['qty'])==('stock',None,1)
    j=(await call('rescue',scope='lots',lot='D'))['items'][0]
    assert j['projected']==j['count']==1 and j['restore']==0
    assert (await call('rescue',scope='lots',limit=2))['nextOffset']==2
    assert (await call('rescue',scope='sources',lot='D'))['items'][0]['limit']==1

async def correct_tradeoff(call):
    m=await call('summary')
    assert m['status']=='tradeoff' and m['summary']['keep']['missing']==1 and 'observations' not in m
    assert (await call('correct'))['total']==0
    t=(await call('correct',mode='restore',scope='steps',lot='B',line=7))['items'][0]
    assert (t['from'],t['to'],t['qty'])==('D','B',1)
    assert (await call('correct',mode='restore',scope='lots',lot='D'))['items'][0]['change']==-1
    assert (await call('correct',scope='materials',sku='P-8812'))['items'][0]['missing']==1
    assert (await call('correct',scope='observations',limit=3))['nextOffset']==3
    await call('correct',True,mode='invalid')
    await call('correct',True,scope='lots',sku='P-8812')
    await call('correct',True,apply=True)

async def correct_limited(call):
    m=await call('summary')
    assert m['status']=='infeasible'
    assert (await call('correct',scope='sources'))['items'][0]['limit']==0
    assert (await call('correct',mode='restore'))['items']==[]

async def correct_spare(call):
    assert (await call('summary'))['status']=='possible'
    assert (await call('correct'))['items'][0]['from']=='A'

async def reconcile_wrong(call):
    meta=await call('summary')
    assert 'rows' not in meta and meta['summary']['hidden']==1 and meta['summary']['floorMiss']==1
    assert meta['summary']['sameCapacity'] and meta['summary']['sameTotal']
    assert (await call('reconcile',limit=1))['nextOffset']==1
    assert (await call('reconcile',scope='hidden',sku='P-8812'))['items'][0]['offsetQty']==1
    assert (await call('reconcile',lot='B'))['items'][0]['diff']==-1
    assert (await call('reconcile',scope='steps',line=7))['items'][0]['to']=='B'
    assert (await call('reconcile',scope='lots',lot='B'))['items'][0]['floor']=='miss'
    await call('reconcile',True,scope='hidden',lot='B')
    await call('reconcile',True,scope='rows',count=2)

async def reconcile_match(call):
    meta=await call('summary')
    assert meta['status']=='match' and meta['summary']['floorMiss']==0
    assert (await call('reconcile'))['total']==0

async def shelf_pending(call):
    meta=await call('summary')
    assert not meta['shelf']['feasible'] and meta['shelf']['missing']==1 and meta['shelf']['bestMissing']==0
    assert (await call('transfer',scope='shelfSteps'))['total']==0
    assert (await call('transfer',scope='shelfRows',line=2))['items'][0]['verified'] is None

async def shelf_checked(call):
    meta=await call('summary')
    assert 'steps' not in meta['shelf'] and meta['shelf']['feasible'] and meta['summary']['verified'] is None
    assert meta['shelf']['projected']==3 and meta['shelf']['withdrawn']==1 and meta['shelf']['transferred']==2
    assert (await call('transfer',scope='shelfLots',lot='B'))['items'][0]['projected']==1
    assert (await call('transfer',scope='shelfMaterials',sku='C-0421'))['items'][0]['missing']==0
    assert (await call('transfer',scope='shelfSteps',lot='C'))['items'][0]['kind']=='shelf'
    assert (await call('transfer',scope='shelfSteps',limit=2))['nextOffset']==2
    assert (await call('transfer'))['total']==0
    await call('transfer',True,scope='shelfRows',lot='C')

async def protect_ok(call):
    s=await call('summary')
    assert s['protection']['verified']['feasible'] and s['protection']['verified']['unrestricted']==3
    assert s['summary']['verified']==2 and (await call('transfer',lot='B'))['total']==2
    assert (await call('transfer',scope='lots',lot='B'))['items'][0]['minimum']==1
    assert (await call('transfer',scope='verifiedGaps'))['total']==0

async def protect_block(call):
    s=await call('summary')
    assert not s['protection']['verified']['feasible'] and s['summary']['verified'] is None
    assert 'verifiedGaps' not in s and s['protection']['verified']['missing']==1
    assert (await call('transfer'))['total']==0
    assert (await call('transfer',scope='estimateGaps',lot='C'))['items'][0]['shared']
    assert (await call('transfer',scope='verifiedGaps',sku='C-0421'))['items'][0]['available']==1
    await call('transfer',True,scope='verifiedGaps',line=2)

async def transfer_balance(call):
    s=await call('summary')
    assert s['strategy']=='capacity' and s['comparison']['verified']['optimal']
    assert s['comparison']['verified']['sequence']==2 and s['summary']['verified']==3
    assert s['summary']['verifiedQty']==2 and s['summary']['current']==1
    assert (await call('transfer',scope='lots',lot='B'))['items'][0]['sequenceVerified']==1
    assert (await call('transfer',lot='B'))['total']==0
    assert (await call('transfer',lot='D'))['items'][0]['sku']=='P-8812'
    assert (await call('transfer',lot='C'))['items'][0]['sku']=='C-0421'

async def transfer_review(call):
    s=(await call('summary'))['summary']
    assert s['current']==s['verified']==5 and s['estimate']==6
    assert (await call('transfer'))['total']==0
    assert (await call('transfer',scope='estimate',lot='YJ-03'))['items'][0]['from']=='YJ-02'
    assert (await call('transfer',scope='sources',line=7))['items'][0]['verified'] is None
    assert (await call('transfer',scope='lots',limit=1))['nextOffset']==1
    for bad in [dict(scope='commit'),dict(lot='bad'),dict(scope='lots',line=7),dict(qty=1),dict(limit=51)]:
        await call('transfer',True,**bad)

async def transfer_checked(call):
    s=(await call('summary'))['summary']
    assert s['current']==5 and s['verified']==6 and s['verifiedQty']==1
    row=(await call('transfer',scope='verified',sku='P-8812'))['items'][0]
    assert row['fromAfter']==row['toAfter']==4 and row['qty']==1

async def dispatch(call):
    s=await call('summary')
    assert s['summary']['risk']==1 and s['summary']['over']==1 and s['summary']['capacity'] is None
    assert (await call('dispatch',scope='bins',line=2))['items'][0]['balance']==-1
    assert (await call('dispatch',scope='risk',lot='YJ-03'))['items'][0]['actual'] is None
    assert (await call('dispatch',scope='over',limit=1))['nextOffset']==1
    assert (await call('dispatch',scope='all',sku='R-2100'))['total']==2
    for bad in [dict(scope='approve'),dict(lot='bad'),dict(scope='bins',lot='YJ-02'),dict(scope='lots',line=3),dict(actual=9),dict(limit=51)]:
        await call('dispatch',True,**bad)

async def dispatch_empty(call):
    s=await call('summary')
    assert s['summary']['entered']==0 and s['summary']['pending']==12
    assert (await call('dispatch',scope='over'))['total']==0

async def queue(call):
    data=await call('summary')
    assert data['summary']['boards']==6 and data['summary']['buy']==66
    assert data['order']==['YJ-01','YJ-02','YJ-03']
    assert (await call('queue',scope='picks',lot='YJ-03',sku='C-0421'))['items'][0]['before']==4
    assert (await call('queue',scope='short',limit=2))['nextOffset']==2
    assert (await call('queue',scope='lots',lot='YJ-01'))['items'][0]['deferred']==4
    for bad in [dict(lot='bad'),dict(scope='order'),dict(scope='short',lot='YJ-01'),dict(limit=51),dict(file='anything')]:
        await call('queue',True,**bad)

async def queue_split(call):
    data=await call('summary')
    assert data['mode']=='split' and data['summary']['required']==104
    assert (await call('queue',scope='lots',lot='YJ-02'))['items'][0]['pick']==2

async def handoff(call):
    summary=await call('summary')
    assert summary['lot']=='YJ-042' and not summary['summary']['canApply']
    assert summary['summary']['capacity'] is None and len(summary['sources'])==2
    assert (await call('handoff',scope='conflict'))['items'][0]['choices']==[dict(value=5,ids=[1]),dict(value=7,ids=[2])]
    assert (await call('handoff',scope='same'))['items'][0]['actual']==10
    assert (await call('handoff',limit=3))['nextOffset']==3
    for bad in [dict(scope='approve'),dict(choose=2),dict(limit=51)]:
        await call('handoff',True,**bad)

async def handoff_revised(call):
    data=await call('summary')
    assert data['revision']['summary']==dict(changed=3,retained=1,cleared=1,newConflicts=1,resolved=1,remaining=2)
    assert not data['summary']['canApply']
    assert (await call('handoff',scope='revision',limit=2))['nextOffset']==2
    assert (await call('handoff',scope='revision',location='B02'))['items'][0]['previousSource']==2
    assert (await call('handoff',scope='revision',offset=2))['items'][0]['to']==0
    assert (await call('handoff',scope='selected'))['items'][0]['line']==5
    await call('handoff',True,scope='revision',source=1)

async def handoff_chosen(call):
    s=(await call('summary'))['summary']
    assert s['capacity']==6 and s['canApply'] and s['total']==54
    assert (await call('handoff',scope='selected',location='B02'))['items'][0]['selected']==2

async def recover(call):
    s=(await call('summary'))['summary']
    assert s['projected']==4 and s['unresolved']==2 and s['paired']==1 and s['returnQty']==1
    assert (await call('recover',scope='attention',limit=2))['nextOffset']==2
    assert (await call('recover',scope='returns'))['items'][0]['sku']=='C-0421'
    assert (await call('recover',scope='paired'))['total']==2
    assert (await call('recover',scope='recount',location='B02'))['items'][0]['book']==3
    for bad in [dict(scope='groups',location='B02'),dict(scope='adjust'),dict(remaining=3),dict(limit=52)]:
        await call('recover',True,**bad)

async def recovered(call):
    s=(await call('summary'))['summary']
    assert s['projected']==6 and s['topUp']==2 and s['unresolved']==0
    assert (await call('recover',scope='topup'))['items'][0]['verifiedQty']==2

async def receipt(call):
    s=(await call('summary'))['summary']
    assert s['capacity']==4 and s['short']==3 and s['extra']==1
    assert (await call('receipt',scope='attention',limit=2))['nextOffset']==2
    g=(await call('receipt',scope='groups',sku='R-2100'))['items'][0]
    assert g['delta']==0 and g['short']==g['extra']==1
    assert (await call('receipt',location='B03'))['items'][0]['delta']==1
    for bad in [dict(scope='groups',location='B01'),dict(limit=100),dict(actual=88),dict(scope='edit')]:
        await call('receipt',True,**bad)

async def receipt_blank(call):
    s=(await call('summary'))['summary']
    assert s['capacity'] is None and s['entered']==0 and s['boards']==3
    assert (await call('receipt',scope='pending'))['total']==6

async def kit(call):
    s=(await call('summary'))['summary']
    assert s['capacity']==6 and s['total']==54 and s['nextGap']==3
    g=(await call('kit',scope='blockers'))['items']
    assert len(g)==1 and g[0]['sku']=='R-2100' and g[0]['targetGap']==12 and g[0]['nextNeed']==23
    assert (await call('kit',scope='picks',limit=3))['nextOffset']==3
    v=(await call('kit',scope='picks',location='B03'))['items'][0]
    assert v['take']==9 and v['after']==1 and v['refs']==['R1','R2','R3']
    for bad in [dict(location='B03'),dict(limit=51),dict(scope='write'),dict(pick=10)]:
        await call('kit',True,**bad)

async def kit_small(call):
    s=(await call('summary'))['summary']
    assert s['pick']==3 and s['capacity']==6 and s['total']==30
    assert (await call('kit',scope='picks',sku='R-2100'))['total']==1

async def stock(call):
    s=await call('summary')
    assert s['summary']['buy']==44 and s['status']=='ready'
    assert (await call('stock',scope='buy',limit=2))['nextOffset']==2
    g=(await call('stock',sku='R-2100'))['items'][0]
    assert g['buy']==15 and g['refs']==['R1','R2','R3']
    detail=await call('stock',index=g['index'],offset=1)
    assert detail['items'][0]['line']==6 and detail['items'][0]['available']==10
    for bad in [dict(index=7),dict(index=0,sku='C-0421'),dict(limit=60),dict(file='stock.csv')]:
        await call('stock',True,**bad)

async def draft(call):
    s=await call('summary')
    assert s['status']=='ready' and s['summary']['total']==87 and s['summary']['spare']==7
    groups=await call('draft',limit=4)
    g=groups['items'][3]
    assert g['perBoard']==3 and g['total']==32 and groups['nextOffset']==4
    ev=await call('draft',group=g['index'],offset=2,limit=1)
    assert ev['items'][0]['ref']=='R3' and ev['items'][0]['pcb']['line']==33
    assert (await call('draft',scope='excluded'))['items'][0]['ref']=='TP1'
    assert (await call('draft',ref='U1'))['items'][0]['values']['sku']=='P-8812'
    for bad in [dict(path='other'),dict(group=3,ref='R2'),dict(group=999),dict(boards=40),dict(limit=51)]:
        await call('draft',True,**bad)

async def draft_plan(call):
    s=await call('summary')
    assert s['status']=='review' and s['summary']['blocked']==2
    assert [t['ref'] for t in (await call('draft',scope='blocked'))['items']]==['C1','U2']
    assert (await call('draft',ref='R1'))['items'][0]['values']['sku']=='R-2470'

async def recheck(call):
    s=await call('summary')
    assert s['summary']['before']==7 and s['summary']['after']==3
    assert (await call('recheck',scope='introduced'))['items'][0]['ref']=='U1'
    assert (await call('recheck',scope='changed'))['items'][0]['ref']=='R3'
    dup=(await call('recheck',ref='J1'))['items'][0]
    ev=await call('recheck',index=dup['index'],limit=1,offset=1)
    assert ev['before']['records'][0]['line']==7 and ev['after']['records'][0]['line']==9
    assert ev['after']['location']['source']['line']==24
    other=await call('recheck',index=0)
    assert other['before']['records'][0]['values']['sku']=='P-8812'
    assert other['after']['records'][0]['values']['sku']=='P-8802'
    for bad in [dict(path='other'),dict(scope='bad'),dict(index=0,ref='R1'),dict(limit=51)]:
        await call('recheck',True,**bad)

async def recheck_excel(call):
    s=await call('summary')
    assert s['status']=='match' and s['summary']['resolved']==7
    assert s['before']['sheet']=='试产复核' and s['after']['sheet']=='已校正'
    entry=(await call('recheck',ref='C1'))['items'][0]
    assert entry['kind']=='corrected'
    ev=await call('recheck',index=entry['index'])
    assert ev['before']['records'][0]['addresses']['sku']=='D6'
    assert ev['after']['records'][0]['values']['sku']=='C-0421'

async def bom_workbook(call):
    s=await call('summary')
    assert s['source']['sheet']=='试产复核' and s['source']['header']==5
    assert s['summary']['review']==7
    assert (await call('bom',scope='rows',offset=2,limit=1))['items'][0]['addresses']['qty']=='C9'
    assert (await call('bom',index=0))['records'][0]['addresses']['sku']=='D6'
    assert (await call('bom',scope='duplicate'))['items'][0]['lines']==[8,12]
    await call('bom',True,sheet='已校正')

async def bom_variant(call):
    assert (await call('summary'))['variant']['uuid']=='v-port'
    assert (await call('bom',scope='blocked'))['total']==2
    assert (await call('bom',scope='part'))['total']==2
    assert (await call('bom',index=0))['project'][0]['fields']['sku']['source']=='VARIANT DEVICE'

async def main():
    global target
    print('Python MCP SDK',version('mcp'))
    import subprocess
    with tempfile.TemporaryDirectory() as tmp:
        for name,amount,probe in [('完成.json',1,replay_ready),('缺料.json',0,replay_short)]:
            path=Path(tmp)/name
            subprocess.check_output(['node','export-replay.js',path,'--rescue','--case=wrong','--reserve=L7:'+str(amount)],cwd=BASE)
            await session(['--replay',path],probe)
        await session(['--compare-replay',Path(tmp)/'缺料.json',Path(tmp)/'完成.json'],pair_stock)
        alt=Path(tmp)/'混合.json'
        pairfile=Path(tmp)/'双档.json'
        subprocess.check_output(['node','export-replay.js',alt,'--rescue','--case=mixed','--reserve=L7:1'],cwd=BASE)
        subprocess.check_output(['node','export-replay.js',pairfile,'--compare-replay',Path(tmp)/'完成.json',alt],cwd=BASE)
        await session(['--compare-replay',pairfile],pair_counts)
        await session(['--exchange',alt,'--ticket=YJ-32'],exchange_blank)
        slip=Path(tmp)/'收发.json'
        code="const a=require('./exchange'),c=a.open(JSON.parse(require('fs').readFileSync(process.argv[1])));process.stdout.write(JSON.stringify(a.save(c,[[1,1,0],[2,1,2]])))"
        slip.write_bytes(subprocess.check_output(['node','-e',code,alt],cwd=BASE))
        await session(['--exchange',slip],exchange_offset)
        await session(['--final-count',slip],final_empty)
        counted=Path(tmp)/'终盘.json'
        finalcode="const a=require('./final-count'),c=a.open(JSON.parse(require('fs').readFileSync(process.argv[1])));process.stdout.write(JSON.stringify(a.save(c,c.report.rows.map(t=>[t.lot,t.line,t.plan+(t.line===7?(t.lot==='A'?1:t.lot==='B'?-1:0):0)]))))"
        counted.write_bytes(subprocess.check_output(['node','-e',finalcode,slip],cwd=BASE))
        await session(['--final-count',counted],final_short)
        stocked=Path(tmp)/'终盘全数.json'
        stocked.write_bytes(subprocess.check_output(['node','-e',finalcode.replace("t.plan+(t.line===7?(t.lot==='A'?1:t.lot==='B'?-1:0):0)","t.plan"),slip],cwd=BASE))
        both=[stocked,samples/'Orbit-clean.tsv',samples/'Orbit-change34.tsv']
        await session(['--cutover',*both,samples/'Trial34.json'],cutover_all)
        mixed=Path(tmp)/'改版.json'
        subprocess.check_output(['node','export-cutover.js',mixed,*both,samples/'Split34.json'],cwd=BASE)
        await session(['--cutover',mixed],cutover_split)
        budget=Path(tmp)/'限量条件.json'
        budget.write_text('{"sku":"R-4700","quantity":1}',encoding='utf-8')
        await session(['--pool',mixed,budget],pool_limit)
        pooled=Path(tmp)/'分配.html'
        subprocess.check_output(['node','export-pool.js',pooled,mixed,budget],cwd=BASE)
        await session(['--pool',pooled],pool_saved)
        jointopt=Path(tmp)/'联合条件.json'
        jointopt.write_text('{"supplies":[["R-4700",1],["R-2100",5]],"target":4}',encoding='utf-8')
        await session(['--joint',mixed,jointopt],joint_limited)
        joint=Path(tmp)/'联合分配.html'
        subprocess.check_output(['node','export-joint.js',joint,mixed,jointopt],cwd=BASE)
        await session(['--joint',joint],joint_saved)
        snapshot=Path(tmp)/'交接中.json'
        patch=Path(tmp)/'甲班修订.xlsx'
        for dest,mode in [(snapshot,'session'),(patch,'3')]:
            dest.write_bytes(subprocess.check_output(['node','test-session.js','--sample',mode],cwd=BASE))
        await session(['--handoff','--lot=YJ-042','--resume='+str(snapshot),'--replace=1:'+str(patch)],handoff_revised)
    await session(['--transfer','--demo-balance','--strategy=capacity','--verified=A:L2:1','--verified=A:L7:1'],transfer_balance)
    protect=['--transfer','--demo-balance','--verified=A:L2:1','--verified=A:L7:1','--protect=B:1']
    await session(['--rescue','--case=wrong'],rescue_pending)
    await session(['--rescue','--case=wrong','--reserve=L7:0'],rescue_zero)
    await session(['--rescue','--case=wrong','--reserve=L7:1'],rescue_checked)
    await session(['--correct','--case=wrong'],correct_tradeoff)
    await session(['--correct','--case=wrong','--cap=D:L7:0'],correct_limited)
    await session(['--correct','--case=spare'],correct_spare)
    await session(['--reconcile','--case=wrong'],reconcile_wrong)
    await session(['--reconcile','--case=match'],reconcile_match)
    await session(['--transfer','--demo-shelf'],shelf_pending)
    await session(['--transfer','--demo-shelf','--shelf=L2:1'],shelf_checked)
    await session(protect,protect_ok)
    await session([*protect,'--protect=C:1'],protect_block)
    await session(['--transfer'],transfer_review)
    await session(['--transfer','--verified=YJ-02:L7:1'],transfer_checked)
    await session(['--dispatch'],dispatch_empty)
    await session(['--dispatch','--demo-fill'],dispatch)
    await session(['--queue'],queue)
    await session(['--queue','--mode=split'],queue_split)
    await session(['--handoff'],handoff)
    await session(['--handoff','--choose=L7:2'],handoff_chosen)
    await session(['--recover'],recover)
    await session(['--recover','--recount=L7:2'],recovered)
    await session(['--receipt'],receipt)
    await session(['--receipt','--blank','--pick=3'],receipt_blank)
    await session(['--kit'],kit)
    await session(['--kit','--pick=3'],kit_small)
    await session(['--stock'],stock)
    await session(['--draft','--boards=10','--spare=5'],draft)
    await session(['--draft','--variant=v-port'],draft_plan)
    await session(['--recheck'],recheck)
    await session(['--recheck',samples/'Orbit.xlsx',samples/'Orbit.xlsx','--old-sheet=试产复核','--sheet=已校正',samples/'Orbit.eprj3',samples/'Located.epcb2',samples/'V-Power.esch2',samples/'V-Logic.esch2'],recheck_excel)
    await session(['--bom'],bom)
    await session(['--bom',samples/'Orbit.xlsx','--sheet=试产复核',samples/'Orbit.eprj3',samples/'Located.epcb2',samples/'V-Power.esch2',samples/'V-Logic.esch2'],bom_locations)
    await session(['--bom',samples/'Orbit.xlsx','--sheet=试产复核','--header=5',samples/'Orbit.eprj3',samples/'Aligned.epcb2',samples/'V-Power.esch2',samples/'V-Logic.esch2'],bom_workbook)
    await session(['--bom',samples/'Orbit-clean.tsv','--variant=v-port',samples/'Orbit.eprj3',samples/'Aligned.epcb2',samples/'V-Power.esch2',samples/'V-Logic.esch2',samples/'Orbit.evar'],bom_variant)
    await session(['--variants'],variants)
    await session(['--variants',samples/'Orbit.eprj3',samples/'Aligned.epcb2',samples/'V-Power.esch2',samples/'V-Logic.esch2',samples/'Duplicate.evar'],collision)
    await session(['--cross'],cross)
    await session(['--cross',samples/'Orbit.eprj3',samples/'Aligned.epcb2',samples/'Power.esch2'],partial)
    await session(['--demo'],demo)
    await session(['--layout'],placement)
    await session(['--routes'],routes)
    await session(['--pours'],pours)
    await session(['--records'],records)
    await session(['--footprints'],footprints)
    await session([samples/'library.epcb2',samples/'lostpad.epcb2'],missing_pad)
    await session([samples/'project.epcb2',samples/'edited.epcb2',samples/'recordPlan.json'],confirmed_rule)
    await session([samples/'zones.epcb2',samples/'orphan.epcb2'],orphan)
    await session([samples/'traces.epcb2',samples/'split.epcb2'],segmented)
    await session([samples/'origin.epcb2',samples/'drift.epcb2'],anchored)
    with tempfile.TemporaryDirectory(dir=BASE) as tmp:
        target=Path(tmp)/'测试 工程.epcb2'
        target.write_bytes((samples/'planned.epcb2').read_bytes())
        await session([samples/'base.epcb2',target,samples/'intent.json'],locked)
        await session([samples/'base.epcb2',target,samples/'intent.json'],demo)
    await session([samples/'base.epcb2',samples/'rename.epcb2'],unchanged_except_name)
    await session([samples/'base.epcb2',samples/'missing.epcb2',samples/'intent.json'],missing)

if __name__=='__main__':
    asyncio.run(asyncio.wait_for(main(),timeout=185))

