"""Read-only Agent probes for the offline quote service."""
import asyncio,json,sys
from pathlib import Path
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client
base=Path(__file__).resolve().parent
root=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else base.parent/'采购演示'

async def run(number):
    f=next(root.glob('%02d-*.html'%number))
    params=StdioServerParameters(command='node',args=[str(base/'mcp.js'),'--quote',str(f)])
    async with stdio_client(params) as (reader,writer):
        async with ClientSession(reader,writer) as client:
            h=await client.initialize()
            assert h.serverInfo.name=='boarddelta'
            tools=(await client.list_tools()).tools
            assert {t.name for t in tools}=={'boarddelta_summary','boarddelta_quote'}
            assert all(t.annotations.readOnlyHint for t in tools)
            async def call(tool='quote',fail=False,**kw):
                rep=await client.call_tool('boarddelta_'+tool,arguments=kw)
                assert rep.isError==fail
                if not fail:
                    assert json.loads(rep.content[0].text)==rep.structuredContent
                    return rep.structuredContent
            s=(await call('summary'))['summary']
            if number==1:
                assert s['total']==180
                assert (await call(scope='routes',limit=2))['nextOffset']==2
                assert (await call(sku='R-4700'))['items'][0]['buy']==20
                assert (await call(scope='lots'))['total']==4
                await call(fail=True,scope='lots',sku='C-0680')
                await call(fail=True,order=True)
            if number==4:
                assert s['reason']=='conflict' and s['selected'] is None
                assert (await call(scope='lines'))['total']==0
            if number==9:
                assert (await call(scope='incomplete'))['total']==1
                assert s['unpriced']==1
            print('ok quote',number,h.protocolVersion,flush=True)
async def main():
    for i in (1,4,9):await run(i)
asyncio.run(asyncio.wait_for(main(),timeout=45))
