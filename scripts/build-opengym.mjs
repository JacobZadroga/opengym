import {execFileSync} from 'node:child_process';
import {cpSync,mkdirSync,rmSync,existsSync} from 'node:fs';
if(!existsSync('source-opengym/frontend/node_modules'))execFileSync('npm',['ci','--prefix','source-opengym/frontend','--ignore-scripts'],{stdio:'inherit'});
execFileSync('npm',['--prefix','source-opengym/frontend','run','build'],{stdio:'inherit'});
rmSync('public',{recursive:true,force:true});mkdirSync('public');cpSync('source-opengym/frontend/dist','public',{recursive:true});
