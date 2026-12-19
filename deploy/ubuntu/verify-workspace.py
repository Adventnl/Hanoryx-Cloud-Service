"""Verify a workspace fixture against the disposable cluster, without publishing ports."""
import json
import os
from pathlib import Path
import pwd
import subprocess
import sys
import time
import tempfile
import uuid

root, cluster, project = sys.argv[1:]
root = Path(root)
project = str(uuid.UUID(project))
binding = json.loads((root / 'state' / (project + '.json')).read_text())
db = 'p' + project.replace('-', '')
assert db == binding['db']
account = json.load(sys.stdin)
uid = pwd.getpwnam('hx-runtime').pw_uid
volume = 'hx-check-' + str(uuid.uuid4())
services = []

def pod(*args, data=None):
    return subprocess.run(['sudo','-n','-Hu','hx-runtime','env',f'XDG_RUNTIME_DIR=/run/user/{uid}','podman',*args],
                          input=data, capture_output=True,check=True,timeout=60).stdout.decode().strip()

def start(image, settings, *args):
    values = ''.join(f'{key}={value}\n' for key,value in settings.items())
    with tempfile.NamedTemporaryFile() as env:
        env.write(values.encode())
        env.flush()
        os.fchown(env.fileno(),uid,-1)
        try:
            service = pod('run','-d','--network','container:'+cluster,'--pull=never','--memory','384m',
                          '--env-file',env.name,*args,image)
        except subprocess.CalledProcessError as exc:
            raise RuntimeError(exc.stderr.decode()[:90]) from None
    services.append(service)
    return service

def uri(role):
    return f"postgresql://{db}_{role}:{binding[role+'_password']}@127.0.0.1:5432/{db}"

pod('volume','create',volume)
try:
    with subprocess.Popen(['tar','-cf','-','-C',root/'hanoryx-cloud'/db,'.'],stdout=subprocess.PIPE) as txn:
        subprocess.run(['sudo','-n','-Hu','hx-runtime','env',f'XDG_RUNTIME_DIR=/run/user/{uid}','podman','volume','import',volume,'-'],stdin=txn.stdout,check=True)
        if txn.wait(): raise RuntimeError("Object archive error")
    external=f'http://127.0.0.1:7481/{project}'
    start('e71d986b432eb396980d0f27e50a289e7bf3ff1a447e372f97b3e47d1ca2b3d8',{
        'API_EXTERNAL_URL':external+'/auth/v1','GOTRUE_API_HOST':'127.0.0.1','GOTRUE_API_PORT':'9999',
        'GOTRUE_DB_DRIVER':'postgres','GOTRUE_DB_NAMESPACE':'auth','GOTRUE_DB_DATABASE_URL':uri('auth'),
        'GOTRUE_SITE_URL':external,'GOTRUE_DISABLE_SIGNUP':'true','GOTRUE_EXTERNAL_EMAIL_ENABLED':'true',
        'GOTRUE_JWT_SECRET':binding['key'],'GOTRUE_JWT_ISSUER':external+'/auth/v1',
        'GOTRUE_JWT_AUD':db,'GOTRUE_JWT_DEFAULT_GROUP_NAME':db+'_user','GOTRUE_JWT_ADMIN_ROLES':db+'_auth_admin'})
    storage=start('92f9e268888c2536e0c0c9c688582e13938bfb0795196ec7e9428401aee1df22',{
        'DATABASE_URL':uri('storage'),'DATABASE_MAX_CONNECTIONS':'3','AUTH_JWT_SECRET':binding['key'],
        'ANON_KEY':binding['anon'],'SERVICE_KEY':binding['anon'],'DB_ANON_ROLE':db+'_anonymous',
        'DB_AUTHENTICATED_ROLE':db+'_user','DB_SERVICE_ROLE':db+'_objects','DB_SUPER_USER':db+'_storage',
        'DB_INSTALL_ROLES':'false','DB_ALLOW_MIGRATION_REFRESH':'false','STORAGE_BACKEND':'file',
        'GLOBAL_S3_BUCKET':'hanoryx','FILE_STORAGE_BACKEND_PATH':'/var/lib/storage','TENANT_ID':db,
        'STORAGE_PUBLIC_URL':external,'REGION':'local','ENABLE_IMAGE_TRANSFORMATION':'false'},
        '-v',volume+':/var/lib/storage:U')
    check="""
    const cred=JSON.parse(require('fs').readFileSync(0,'utf8'))
    async function check(){
      const r=await fetch('http://127.0.0.1:9999/token?grant_type=password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(cred)})
      if(!r.ok)throw Error('Login failed')
      const {access_token,user}=await r.json()
      const file=await fetch('http://127.0.0.1:5000/object/authenticated/files/'+user.id+'/hx-recovery-check.txt',{headers:{authorization:'Bearer '+access_token}})
      if(!file.ok||await file.text()!=='Hanoryx restore check')throw Error('File verification failed')
    }
    check().catch(()=>process.exit(1))
    """
    for _ in range(12):
        time.sleep(1)
        try:
            pod('exec','-i',storage,'node','-e',check,data=json.dumps({k:account[k] for k in ('email','password')}).encode())
            break
        except subprocess.CalledProcessError:
            continue
    else: raise RuntimeError("Restored login or file read failed")
    assert pod('exec',cluster,'psql','-At','-U','postgres','-d',db,'-c',"select count(*) from app.notes where body='Hanoryx restore check'")=='1'
    print("Restored app note, password sign-in and authenticated file download passed")
finally:
    for service in services[::-1]:pod('rm','-fv',service)
    pod('volume','rm',volume)
