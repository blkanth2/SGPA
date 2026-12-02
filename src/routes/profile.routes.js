const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { profileUpdateSchema, changePasswordSchema, validateBody } = require('../utils/validators');
const {
  getProfile,
  updateProfile,
  uploadPhoto,
  changePassword,
} = require('../controllers/profile.controller');

const router = express.Router();
router.use(requireAuth);

router.get('/', getProfile);
router.patch('/', validateBody(profileUpdateSchema), updateProfile);
router.post('/photo', upload.single('photo'), uploadPhoto);
router.post('/change-password', validateBody(changePasswordSchema), changePassword);

module.exports = router;
