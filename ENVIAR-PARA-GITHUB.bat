@echo off
chcp 65001 >nul
setlocal
title Enviar CEIDOSE para o GitHub
cd /d "%~dp0"
echo.
echo  ENVIAR O CEIDOSE PARA O GITHUB
echo  ==============================
where git >nul 2>nul
if errorlevel 1 (
  echo  O programa Git nao esta instalado. Instale-o em https://git-scm.com e volte a abrir este ficheiro.
  echo  Alternativa: no GitHub, Add file - Upload files, e arraste o CONTEUDO desta pasta.
  pause
  exit /b 1
)
set /p REPO=Cole o endereco do repositorio (ex: https://github.com/utilizador/CEIDOSE-WIN.git): 
if "%REPO%"=="" (
  echo  Endereco vazio.
  pause
  exit /b 1
)
if not exist ".git" git init
git config user.name >nul 2>nul || git config user.name "CEIDOSE"
git config user.email >nul 2>nul || git config user.email "ceidose@example.invalid"
git branch -M main
git remote remove origin >nul 2>nul
git remote add origin %REPO%
echo.
echo  A obter o estado actual do repositorio...
git fetch origin main
if not errorlevel 1 git reset origin/main
git add -A
git commit -m "Actualizacao do projecto CEIDOSE"
echo.
echo  A enviar (pode abrir uma janela para entrar na conta GitHub)...
git push -u origin main
if errorlevel 1 (
  echo.
  echo  O envio falhou. Tire uma foto desta janela e envie-a.
  pause
  exit /b 1
)
echo.
echo  Concluido. Abra o separador Actions no GitHub para ver o instalador a ser gerado.
pause
