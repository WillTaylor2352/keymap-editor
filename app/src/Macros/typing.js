// Turn text into a sequence of &kp steps ("Create Typing Sequence").
// Key names are ZMK keycodes (dt-bindings/zmk/keys.h).

const SYMBOLS = {
  ' ': 'SPACE',
  '\n': 'RET',
  '\t': 'TAB',
  '.': 'DOT',
  ',': 'COMMA',
  '!': 'EXCL',
  '?': 'QMARK',
  '-': 'MINUS',
  _: 'UNDER',
  '=': 'EQUAL',
  '+': 'PLUS',
  '/': 'FSLH',
  '\\': 'BSLH',
  ';': 'SEMI',
  ':': 'COLON',
  "'": 'SQT',
  '"': 'DQT',
  '(': 'LPAR',
  ')': 'RPAR',
  '[': 'LBKT',
  ']': 'RBKT',
  '{': 'LBRC',
  '}': 'RBRC',
  '@': 'AT',
  '#': 'HASH',
  $: 'DLLR',
  '%': 'PRCNT',
  '^': 'CARET',
  '&': 'AMPS',
  '*': 'STAR',
  '~': 'TILDE',
  '`': 'GRAVE',
  '<': 'LT',
  '>': 'GT',
  '|': 'PIPE'
}

const key = code => ({ value: code, params: [] })

/** @returns {{ steps: Array, unsupported: string[] }} */
export function textToSteps (text) {
  const steps = []
  const unsupported = []

  for (const ch of text.replace(/\r\n/g, '\n')) {
    let param = null
    if (/^[a-z]$/.test(ch)) param = key(ch.toUpperCase())
    else if (/^[A-Z]$/.test(ch)) param = { value: 'LS', params: [key(ch)] }
    else if (/^[0-9]$/.test(ch)) param = key(`N${ch}`)
    else if (SYMBOLS[ch]) param = key(SYMBOLS[ch])

    if (param) steps.push({ value: '&kp', params: [param] })
    else if (!unsupported.includes(ch)) unsupported.push(ch)
  }

  return { steps, unsupported }
}
