#!/bin/zsh
cd "${0:A:h}"
export PYTHONDONTWRITEBYTECODE=1
export PATH="/opt/homebrew/bin:/opt/homebrew/opt/ffmpeg-full/bin:/usr/local/bin:/usr/bin:/bin:/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS:$PATH"
url='http://127.0.0.1:18746'
if ! curl -fsS --max-time 2 "$url/api/info" 2>/dev/null | /usr/bin/grep -q stagecut; then
  mkdir -p 工程
  nohup python3 程序/server.py > 工程/运行.log 2>&1 </dev/null &
  for n in {1..35}; do
    curl -fsS --max-time 1 "$url/api/info" 2>/dev/null | /usr/bin/grep -q stagecut && break
    sleep .2
  done
fi
if curl -fsS --max-time 2 "$url/api/info" 2>/dev/null | /usr/bin/grep -q stagecut; then
  open "$url/?demo=director"
else
  print '启动失败，请查看工程/运行.log。'; read
fi
