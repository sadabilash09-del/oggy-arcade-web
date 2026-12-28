export const GARAGE = {
  aurora:{name:'Aurora GT',type:'Silver grand tourer',color:'#b9c3cc',shape:'gt'},
  vega:{name:'Vega R',type:'Mid-engine hypercar',color:'#c9d2db',shape:'hyper'},
  inferno:{name:'Inferno RS',type:'Track supercar',color:'#e13c29',shape:'track'}
};
export function vehicle(id){return Object.hasOwn(GARAGE,id)?GARAGE[id]:GARAGE.aurora}
export function vehicleId(id){return Object.hasOwn(GARAGE,id)?id:'aurora'}
