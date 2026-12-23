export const DELIVERY_LIMIT_KM = 8;
export const originAddress = 'Rua das Paineiras, 225, Jardim São Paulo, Americana - SP, 13468-060';
const originCep = '13468060';

export function deliveryDistanceKm(origin,destination){
  const radians = degrees => degrees * Math.PI / 180;
  const latitude = radians(destination.lat-origin.lat);
  const longitude = radians(destination.lng-origin.lng);
  const chord = Math.sin(latitude/2)**2 + Math.cos(radians(origin.lat))*Math.cos(radians(destination.lat))*Math.sin(longitude/2)**2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.min(1,chord)));
}

async function geocode(address,cep,key,fetcher){
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search = new URLSearchParams({address,components:'country:BR|postal_code:'+cep,language:'pt-BR',key}).toString();
  const response = await fetcher(url,{signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!response.ok)throw Error('maps_unavailable');
  const data = await response.json();
  if(data.status==='ZERO_RESULTS')return null;
  if(data.status!=='OK')throw Error('maps_unavailable');
  const valid = data.results.filter(result=>{
    const {lat,lng}=result.geometry?.location??{};
    const postalCode=result.address_components?.find(component=>component.types.includes('postal_code'))?.long_name;
    const number=result.address_components?.find(component=>component.types.includes('street_number'))?.long_name;
    return !result.partial_match && ['ROOFTOP','RANGE_INTERPOLATED'].includes(result.geometry?.location_type) &&
      postalCode?.replace(/\D/g,'')===cep && number && new RegExp('(?:^|[^0-9])'+number.replace(/[^0-9]/g,'')+'(?:[^0-9]|$)').test(address) &&
      Number.isFinite(lat) && Math.abs(lat)<=90 && Number.isFinite(lng) && Math.abs(lng)<=180;
  });
  if(valid.length!==1)return null;
  return valid[0].geometry.location;
}

export async function checkDeliveryArea(address,cep,key,fetcher=fetch){
  const [origin,destination]=await Promise.all([
    geocode(originAddress,originCep,key,fetcher),
    geocode(address+', CEP '+cep+', Brasil',cep,key,fetcher)
  ]);
  if(!origin)throw Error('maps_unavailable');
  if(!destination)return {status:'address_not_found'};
  const distanceKm=deliveryDistanceKm(origin,destination);
  return {status:distanceKm<=DELIVERY_LIMIT_KM?'inside':'outside',distanceKm,limitKm:DELIVERY_LIMIT_KM};
}
