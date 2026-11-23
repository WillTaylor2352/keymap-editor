const process = require('process')
require('dotenv/config')

const PORT = process.env.PORT || 8080
const ENABLE_DEV_SERVER = process.env.ENABLE_DEV_SERVER
const ENABLE_GITHUB = process.env.ENABLE_GITHUB
const GITHUB_APP_NAME = process.env.GITHUB_APP_NAME
const GITHUB_APP_PRIVATE_KEY = process.env.GITHUB_APP_PRIVATE_KEY
const GITHUB_APP_ID = process.env.GITHUB_APP_ID
const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET
const GITHUB_OAUTH_CALLBACK_URL = process.env.GITHUB_OAUTH_CALLBACK_URL
const APP_BASE_URL = process.env.APP_BASE_URL

// Local mode: where the zmk-config checkout lives and which keyboard/layout to
// edit. All optional; see local-source.js for the defaults.
const ZMK_CONFIG_PATH = process.env.ZMK_CONFIG_PATH
const ZMK_KEYBOARD = process.env.ZMK_KEYBOARD
const ZMK_LAYOUT = process.env.ZMK_LAYOUT

module.exports = {
  PORT,
  ENABLE_DEV_SERVER,
  ENABLE_GITHUB,
  GITHUB_APP_NAME,
  GITHUB_APP_PRIVATE_KEY,
  GITHUB_APP_ID,
  GITHUB_CLIENT_ID,
  GITHUB_CLIENT_SECRET,
  GITHUB_OAUTH_CALLBACK_URL,
  APP_BASE_URL,
  ZMK_CONFIG_PATH,
  ZMK_KEYBOARD,
  ZMK_LAYOUT
}
