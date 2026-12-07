#Requires -Version 5.1
<#
.SYNOPSIS
    Выравнивает громкость музыки и звуковых эффектов игры.

.DESCRIPTION
    Скрипт нужен только разработчику и запускается вручную. Игра его не
    использует: она просто загружает уже выровненные файлы из src/assets/audio.

    Для каждого файла измеряется громкость, считается поправка и применяется
    через ffmpeg с перекодированием в тот же формат. Повторный запуск безопасен:
    цель задана абсолютно, поэтому второй прогон даст поправку около 0 дБ.

    Цели:
      - музыка  -21 LUFS  (на 5 дБ, то есть примерно на 44%, тише эффектов);
      - эффекты -16 LUFS по максимальной мгновенной громкости;
      - клик интерфейса -3 dBTP по пику: файл длиной 10 мс слишком короткий
        для надёжного замера громкости, а для щелчка важен именно пик;
      - урон -18 dBFS по RMS: 210 мс тоже короче окна мгновенной громкости;
      - пик любого файла не выше -1.5 dBTP, громче этого скрипт не поднимает.

.PARAMETER DryRun
    Только показать измеренную громкость и планируемую поправку, ничего не менять.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/normalize-audio.ps1 -DryRun

.EXAMPLE
    npm run audio:normalize
#>
[CmdletBinding()]
param(
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$projectRoot = Split-Path -Parent $PSScriptRoot
$audioRoot = Join-Path $projectRoot 'src\assets\audio'

# Предел истинного пика: оставляет запас, чтобы после микширования не было клиппинга.
$peakCeiling = -1.5

function Find-Ffmpeg {
    $command = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }

    # winget кладёт ffmpeg в пакеты и обновляет PATH, но текущая оболочка
    # может об этом ещё не знать.
    $packages = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Packages'
    if (Test-Path -LiteralPath $packages) {
        $found = Get-ChildItem -LiteralPath $packages -Recurse -Filter 'ffmpeg.exe' -ErrorAction SilentlyContinue |
            Select-Object -First 1 -ExpandProperty FullName
        if ($found) { return $found }
    }

    throw 'ffmpeg не найден. Установите его: winget install Gyan.FFmpeg'
}

function Get-Number {
    param(
        [string]$Text,
        [string]$Pattern,
        [switch]$Last
    )

    $matches = [regex]::Matches($Text, $Pattern, [Text.RegularExpressions.RegexOptions]::Multiline)
    if ($matches.Count -eq 0) { return $null }

    $match = if ($Last) { $matches[$matches.Count - 1] } else { $matches[0] }
    return [double]::Parse($match.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture)
}

function Measure-Track {
    param(
        [string]$Ffmpeg,
        [string]$Path
    )

    # ffmpeg пишет отчёты в stderr, а при ErrorActionPreference = Stop любая
    # такая строка считалась бы ошибкой. Поэтому здесь временно Continue.
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $log = (& $Ffmpeg -hide_banner -nostats -loglevel verbose -i $Path `
                -af 'ebur128=peak=true,volumedetect' -f null - 2>&1) -join "`n"
    } finally {
        $ErrorActionPreference = $previousPreference
    }

    # Максимальная мгновенная громкость: лучший прокси воспринимаемой громкости
    # для эффектов длиной от 400 мс. У коротких файлов кадров нет (-120.7).
    $momentary = [regex]::Matches($log, 'M:\s*(-?[\d.]+)\s+S:') |
        ForEach-Object { [double]::Parse($_.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture) } |
        Measure-Object -Maximum

    $mMax = if ($momentary.Count -gt 0 -and $momentary.Maximum -gt -60) { $momentary.Maximum } else { $null }

    return [pscustomobject]@{
        Integrated = Get-Number -Text $log -Pattern 'I:\s+(-?[\d.]+) LUFS' -Last
        Momentary  = $mMax
        Rms        = Get-Number -Text $log -Pattern 'mean_volume:\s+(-?[\d.]+) dB'
        Peak       = Get-Number -Text $log -Pattern 'Peak:\s+(-?[\d.]+) dBFS' -Last
    }
}

function Get-MeasuredValue {
    param(
        [pscustomobject]$Measurement,
        [string]$Metric
    )

    switch ($Metric) {
        'I'    { return $Measurement.Integrated }
        'M'    { return $Measurement.Momentary }
        'RMS'  { return $Measurement.Rms }
        'PEAK' { return $Measurement.Peak }
        default { throw "Неизвестная метрика: $Metric" }
    }
}

# Формат каждого файла сохраняется, поэтому кодек задаётся явно.
$tracks = @(
    [pscustomobject]@{
        File   = 'soundtrack.mp3'
        Metric = 'I'
        Target = -21.0
        Codec  = @('-c:a', 'libmp3lame', '-b:a', '256k')
    }
    [pscustomobject]@{
        File   = 'sfx\ui_click.ogg'
        Metric = 'PEAK'
        Target = -3.0
        Codec  = @('-c:a', 'libvorbis', '-q:a', '6')
    }
    [pscustomobject]@{
        File   = 'sfx\hurt.mp3'
        Metric = 'RMS'
        Target = -18.0
        Codec  = @('-c:a', 'libmp3lame', '-b:a', '192k')
    }
    [pscustomobject]@{
        File   = 'sfx\boss_roar.mp3'
        Metric = 'M'
        Target = -16.0
        Codec  = @('-c:a', 'libmp3lame', '-b:a', '192k')
    }
    [pscustomobject]@{
        File   = 'sfx\level_up.ogg'
        Metric = 'M'
        Target = -16.0
        Codec  = @('-c:a', 'libvorbis', '-q:a', '6')
    }
    [pscustomobject]@{
        File   = 'sfx\game_over_bad_chest.wav'
        Metric = 'M'
        Target = -16.0
        Codec  = @('-c:a', 'pcm_s16le')
    }
    [pscustomobject]@{
        File   = 'sfx\game_success.mp3'
        Metric = 'M'
        Target = -16.0
        Codec  = @('-c:a', 'libmp3lame', '-b:a', '192k')
    }
)

$ffmpeg = Find-Ffmpeg
Write-Host "ffmpeg: $ffmpeg"
Write-Host ("Режим: {0}" -f $(if ($DryRun) { 'проверка, файлы не меняются' } else { 'запись' }))
Write-Host ''
Write-Host ('{0,-26} {1,-5} {2,8} {3,8} {4,8} {5,8}' -f 'Файл', 'Метр.', 'Было', 'Цель', 'Пик', 'Поправка')
Write-Host ('-' * 76)

$results = @()

foreach ($track in $tracks) {
    $path = Join-Path $audioRoot $track.File
    if (-not (Test-Path -LiteralPath $path)) {
        throw "Нет файла: $path"
    }

    $before = Measure-Track -Ffmpeg $ffmpeg -Path $path
    $measured = Get-MeasuredValue -Measurement $before -Metric $track.Metric
    if ($null -eq $measured) {
        throw "Не удалось измерить $($track.File)"
    }

    $gain = $track.Target - $measured
    $peakRoom = $peakCeiling - $before.Peak
    $limited = $gain -gt $peakRoom
    if ($limited) { $gain = $peakRoom }
    $gain = [math]::Round($gain, 1)

    # Меньше 0.5 дБ не трогаем: перекодирование lossy-файла ради такой мелочи
    # только добавляет потерь, а на слух разница незаметна.
    $threshold = 0.5
    $skip = [math]::Abs($gain) -lt $threshold

    Write-Host ('{0,-26} {1,-5} {2,8:N1} {3,8:N1} {4,8:N1} {5,8:+0.0;-0.0;0.0}' -f `
        $track.File, $track.Metric, $measured, $track.Target, $before.Peak, $gain)

    if ($limited) {
        Write-Host ('    упёрлись в пик {0:N1} dBTP, громче не поднимаем' -f $peakCeiling)
    }

    if (-not $DryRun -and -not $skip) {
        $temp = Join-Path (Split-Path -Parent $path) ('~' + (Split-Path -Leaf $path))
        $codecArgs = $track.Codec
        & $ffmpeg -hide_banner -nostats -loglevel error -y -i $path `
            -af "volume=${gain}dB" @codecArgs $temp
        if ($LASTEXITCODE -ne 0) {
            if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
            throw "ffmpeg не смог обработать $($track.File)"
        }
        Move-Item -LiteralPath $temp -Destination $path -Force
    }

    $results += [pscustomobject]@{
        File    = $track.File
        Metric  = $track.Metric
        Target  = $track.Target
        Gain    = $gain
        Limited = $limited
        Skipped = $skip
    }
}

Write-Host ''
if ($DryRun) {
    Write-Host 'Это был предпросмотр. Запустите без -DryRun, чтобы применить.'
    return
}

Write-Host 'Повторный замер после обработки:'
Write-Host ('{0,-26} {1,10} {2,10}' -f 'Файл', 'Метрика', 'Отклонение')
Write-Host ('-' * 50)

$worst = 0.0
$limitedFiles = @()
foreach ($result in $results) {
    $path = Join-Path $audioRoot $result.File
    $after = Measure-Track -Ffmpeg $ffmpeg -Path $path
    $value = Get-MeasuredValue -Measurement $after -Metric $result.Metric
    $deviation = [math]::Round($value - $result.Target, 1)

    # Файл, который уже стоит на пределе пика, честно не дотягивает до цели:
    # поднимать его дальше можно только лимитером, а он портит атаку.
    if ($result.Limited) {
        $limitedFiles += $result.File
    } elseif ([math]::Abs($deviation) -gt [math]::Abs($worst)) {
        $worst = $deviation
    }

    Write-Host ('{0,-26} {1,10:N1} {2,10:+0.0;-0.0;0.0}' -f $result.File, $value, $deviation)
}

Write-Host ''
if ([math]::Abs($worst) -le 0.5) {
    Write-Host 'Готово: все файлы в пределах 0.5 дБ от цели.'
} else {
    Write-Host ('Готово, но отклонение до {0:+0.0;-0.0} дБ: проверьте файл на слух.' -f $worst)
}

if ($limitedFiles.Count -gt 0) {
    Write-Host ('Уже на пределе пика, поэтому тише цели: {0}' -f ($limitedFiles -join ', '))
}
