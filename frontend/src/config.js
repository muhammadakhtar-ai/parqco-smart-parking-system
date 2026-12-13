// Built-in default parking location, used only until the server value loads
// or if the API is unreachable. The live location is managed by the admin
// in Admin -> Location and served from GET /api/location.
export const PARKING = {
  name: 'PARQCO Parking',
  address: 'Baghdad-ul-Jadeed Campus, Hasilpur Road, Bahawalpur, Punjab, Pakistan',
  lat: 29.3785,
  lng: 71.763,
};
