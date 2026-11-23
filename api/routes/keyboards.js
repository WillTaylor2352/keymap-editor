const { Router } = require('express')
const zmk = require('../services/zmk')

const router = Router()

// Return a readable error to the app instead of Express's HTML stack trace.
const handle = load => (req, res) => {
  try {
    res.json(load())
  } catch (err) {
    console.error(err)
    res.status(500).send(err.message)
  }
}

router.get('/behaviors', handle(zmk.loadBehaviors))
router.get('/keycodes', handle(zmk.loadKeycodes))
router.get('/layout', handle(zmk.loadLayout))
router.get('/keymap', handle(zmk.loadKeymap))
router.post('/keymap', (req, res) => {
  try {
    zmk.saveKeymap(req.body, (err, stdout) => {
      if (err) {
        console.error(err)
        return res.status(500).send(err.message)
      }

      console.log('zmk-config status after save:\n' + stdout)
      res.send()
    })
  } catch (err) {
    console.error(err)
    res.status(500).send(err.message)
  }
})

module.exports = router
