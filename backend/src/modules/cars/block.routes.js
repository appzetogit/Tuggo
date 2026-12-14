import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { requireRole } from '../../middlewares/auth.js';
import { ApiError } from '../../utils/ApiError.js';
import { withCarLock } from '../bookings/availability.js';
import { Booking, CarBlock, SLOT_HOLDING } from '../bookings/booking.model.js';
import { Car } from './car.model.js';

// Owner kuch dates ke liye car unavailable kar sakta hai
export const blockRouter = Router({ mergeParams: true });
blockRouter.use(requireRole('owner'));
blockRouter.use(async (req, _res, next) => {
  const { id } = req.params;
  const own = isValidObjectId(id) && (await Car.exists({ _id: id, ownerId: req.user._id }));
  if (!own) throw new ApiError(404, 'Car not found');
  next();
});

blockRouter.get('/', async (req, res) => {
  const blocks = await CarBlock.find({ carId: req.params.id, to: { $gt: new Date() } }).sort({ from: 1 });
  res.json({ success: true, data: blocks });
});

blockRouter.post('/', async (req, res) => {
  const body = z
    .object({ from: z.coerce.date(), to: z.coerce.date(), reason: z.string().trim().max(200).optional() })
    .refine((b) => b.to > b.from && b.to > new Date(), { path: ['to'], message: 'Invalid dates' })
    .parse(req.body);
  const carId = req.params.id;
  const block = await withCarLock(carId, async (session) => {
    const clash = await Booking.exists({
      carId,
      status: { $in: SLOT_HOLDING },
      start: { $lt: body.to },
      end: { $gt: body.from },
    }).session(session);
    if (clash) throw new ApiError(409, 'There is already a booking on these dates');
    const [doc] = await CarBlock.create([{ ...body, carId }], { session });
    return doc;
  });
  res.status(201).json({ success: true, data: block });
});

blockRouter.delete('/:blockId', async (req, res) => {
  const { id, blockId } = req.params;
  const block = isValidObjectId(blockId) && (await CarBlock.findOneAndDelete({ _id: blockId, carId: id }));
  if (!block) throw new ApiError(404, 'Block not found');
  res.json({ success: true });
});
