const fs = require('fs');
const path = require('path');
const https = require('https');
const os = require('os');
const { execSync } = require('child_process');

const BIN_DIR = path.resolve(__dirname, '../bin');
const FFmpeg_BIN = path.join(BIN_DIR, os.platform() === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');

// URLs for static binaries (using BtbN and other reliable sources)
const BINARIES = {
  'linux-x64': 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz',
  'linux-arm64': 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linuxarm64-gpl.tar.xz',
  'win32-x64': 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
  'darwin-x64': 'https://github.com/eugeneware/ffmpeg-static/releases/download/b5.0.1/darwin-x64',
  'darwin-arm64': 'https://github.com/eugeneware/ffmpeg-static/releases/download/b5.0.1/darwin-arm64'
};

async function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, { headers: { 'User-Agent': 'NodeJS' } }, res => {
      if (res.statusCode === 302 || res.statusCode === 301) {
        return download(res.headers.location, dest).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', reject);
  });
}

async function install() {
  const isTermux = process.env.PREFIX === '/data/data/com.termux/files/usr' || fs.existsSync('/data/data/com.termux/files/usr/bin/ffmpeg');

  if (isTermux) {
    console.log('[@boruto_vk7/opus-ogg] Termux detected. Please use system FFmpeg: "pkg install ffmpeg"');
    return;
  }

  if (fs.existsSync(FFmpeg_BIN)) {
    console.log('[@boruto_vk7/opus-ogg] FFmpeg already installed.');
    return;
  }

  const platform = os.platform();
  const arch = os.arch();
  const key = `${platform}-${arch}`;
  const url = BINARIES[key];

  if (!url) {
    console.log(`[@boruto_vk7/opus-ogg] No pre-built binary for ${key}. Falling back to system ffmpeg.`);
    return;
  }

  if (!fs.existsSync(BIN_DIR)) fs.mkdirSync(BIN_DIR, { recursive: true });

  console.log(`[@boruto_vk7/opus-ogg] Downloading FFmpeg for ${key}...`);
  const tempFile = path.join(BIN_DIR, 'ffmpeg-temp' + (url.endsWith('.zip') ? '.zip' : url.endsWith('.xz') ? '.tar.xz' : ''));
  
  try {
    await download(url, tempFile);
    
    // Extraction logic based on file type
    if (url.endsWith('.zip')) {
      console.log('[@boruto_vk7/opus-ogg] Extracting ZIP...');
      try { 
        execSync(`unzip -o ${tempFile} -d ${BIN_DIR}`); 
        // Find ffmpeg.exe in subfolders and move to root
        const found = execSync(`find ${BIN_DIR} -name ffmpeg.exe`).toString().trim();
        if (found && found !== FFmpeg_BIN) fs.renameSync(found, FFmpeg_BIN);
      } catch { console.error('Failed to unzip. Please install unzip.'); }
    } else if (url.endsWith('.tar.xz')) {
      console.log('[@boruto_vk7/opus-ogg] Extracting TAR.XZ...');
      try { 
        execSync(`tar -xJf ${tempFile} -C ${BIN_DIR} --strip-components=1`); 
        // After strip-components=1, the binary might be in bin/ffmpeg
        const internalBin = path.join(BIN_DIR, 'bin', 'ffmpeg');
        if (fs.existsSync(internalBin)) {
          fs.renameSync(internalBin, FFmpeg_BIN);
        }
      } catch { console.error('Failed to extract tar.xz. Please install tar.'); }
    } else {
      // Direct binary
      fs.renameSync(tempFile, FFmpeg_BIN);
      fs.chmodSync(FFmpeg_BIN, 0o755);
    }

    console.log('[@boruto_vk7/opus-ogg] FFmpeg installed successfully.');
  } catch (err) {
    console.error(`[@boruto_vk7/opus-ogg] Download failed: ${err.message}`);
  } finally {
    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
  }
}

install();
