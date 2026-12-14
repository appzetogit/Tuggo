import { ApiError } from '../../utils/ApiError.js';
import { filePath } from '../kyc/storage.js';

// Booking pehle hi owner/user/admin ke hisab se dhoondhi gayi honi chahiye
export function sendBookingPhoto(res, booking, photoId) {
  const photo = booking.photos.id(photoId);
  if (!photo) throw new ApiError(404, 'Photo not found');
  res.type(photo.mime).set('Cache-Control', 'no-store');
  res.sendFile(filePath(photo.fileName, 'bookings'), { dotfiles: 'allow' });
}
