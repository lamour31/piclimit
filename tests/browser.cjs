'use strict';

const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { chromium } = require('playwright');

module.exports = async function launch() {
  let executablePath = process.env.EDGE_PATH;
  if (!executablePath && process.platform === 'win32') {
    executablePath = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
      .filter(Boolean)
      .map(root => join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
      .find(file => existsSync(file));
  }
  return chromium.launch({ headless: true, executablePath });
};
