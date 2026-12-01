import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const server = spawn('python3', ['-m','http.server','8766','--bind','127.0.0.1'], { cwd: '/home/vipin/leapline', stdio: 'ignore' });
await new Promise(r=>setTimeout(r,700));
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage();
p.on('dialog', d=>d.accept());
await p.goto('http://127.0.0.1:8766/');
await p.evaluate(()=>{localStorage.setItem('leapline.v1', JSON.stringify({profile:{name:'',sport:'basketball',units:'in',heightCm:178,reachCm:237,goalCm:76,days:3,weeks:12,place:'gym',start:Date.now()},jumps:[],sessions:[],pain:[],milestones:[]}));});
await p.reload();
await p.getByRole('button',{name:'Measure',exact:true}).click();
await p.locator('#vid').setInputFiles('/home/vipin/leapline/test/'+process.argv[2]);
await p.waitForFunction(()=>/fps file|assuming/.test(document.querySelector('#fpsl').textContent),null,{timeout:20000});
console.log(await p.locator('#fpsl').textContent());
await p.locator('#auto').click();
await p.waitForFunction(()=>!document.querySelector('#auto').disabled,null,{timeout:120000});

console.log(await p.locator('#mtv').textContent(), await p.locator('#mlv').textContent());
await b.close(); server.kill();
