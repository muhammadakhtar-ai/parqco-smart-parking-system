import { z } from 'zod';
import ParkingLocation from '../models/ParkingLocation.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { broadcast } from '../sockets/io.js';

/**
 * Where the car park is, until an admin sets a location in the panel.
 * Baghdad-ul-Jadeed Campus, The Islamia University of Bahawalpur.
 */
export const DEFAULT_LOCATION = {
  name: 'PARQCO Parking',
  address: 'Baghdad-ul-Jadeed Campus, Hasilpur Road, Bahawalpur, Punjab, Pakistan',
  lat: 29.3785,
  lng: 71.763,
  areaRadiusMeters: 130,
  phone: '',
  openingHours: '',
};

export const locationSchema = z.object({
  name: z.string().trim().min(2, 'Location name is required').max(120),
  address: z.string().trim().min(5, 'Address is required').max(300),
  lat: z.coerce.number().min(-90, 'Latitude must be between -90 and 90').max(90, 'Latitude must be between -90 and 90'),
  lng: z.coerce.number().min(-180, 'Longitude must be between -180 and 180').max(180, 'Longitude must be between -180 and 180'),
  areaRadiusMeters: z.coerce.number().int().min(30, 'Area radius must be at least 30 metres').max(2000, 'Area radius must be at most 2000 metres').default(130),
  phone: z.string().trim().max(30).optional().default(''),
  openingHours: z.string().trim().max(80).optional().default(''),
});

function present(doc) {
  if (!doc) return { ...DEFAULT_LOCATION, isDefault: true, updatedAt: null };
  return {
    name: doc.name,
    address: doc.address,
    lat: doc.lat,
    lng: doc.lng,
    areaRadiusMeters: doc.areaRadiusMeters ?? 130,
    phone: doc.phone || '',
    openingHours: doc.openingHours || '',
    isDefault: false,
    updatedAt: doc.updatedAt,
    updatedByName: doc.updatedBy?.name || null,
  };
}

/** Public: the current parking location for the client map (GET /api/location). */
export const getLocation = asyncHandler(async (_req, res) => {
  const doc = await ParkingLocation.findOne({ key: 'parqco' }).populate('updatedBy', 'name');
  res.json({ success: true, location: present(doc) });
});

/**
 * Admin only: move the parking location to any place (PUT /api/location).
 * Takes effect immediately for every client, including open map pages,
 * which are notified over Socket.IO.
 */
export const updateLocation = asyncHandler(async (req, res) => {
  const { name, address, lat, lng, areaRadiusMeters, phone, openingHours } = req.body;
  const doc = await ParkingLocation.findOneAndUpdate(
    { key: 'parqco' },
    { name, address, lat, lng, areaRadiusMeters, phone, openingHours, updatedBy: req.user?._id ?? null },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  await doc.populate('updatedBy', 'name');
  const location = present(doc);
  broadcast('location:updated', location);
  res.json({ success: true, location });
});
