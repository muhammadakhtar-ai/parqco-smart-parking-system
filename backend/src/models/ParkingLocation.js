import mongoose from 'mongoose';

/**
 * The parking site's public location, shown on the client map.
 * There is exactly one document (key: "parqco"). An admin can move it
 * to any place at any time from Admin → Location; clients always read
 * the current value from GET /api/location.
 */
const parkingLocationSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'parqco' },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    // Size of the parking area circle drawn around the pin, in metres.
    areaRadiusMeters: { type: Number, default: 130, min: 30, max: 2000 },
    // Shown to clients on the map page when the operator sets them.
    phone: { type: String, trim: true, maxlength: 30, default: '' },
    openingHours: { type: String, trim: true, maxlength: 80, default: '' },
    // Who moved the pin last (audit trail for the admin panel).
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export default mongoose.model('ParkingLocation', parkingLocationSchema);
