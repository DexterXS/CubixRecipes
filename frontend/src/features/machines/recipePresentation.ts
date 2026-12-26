import {isStack,valueLabel,missingRecipeSlots,type MachineSlot,type MachineSlotRole,type MachineTemplate,type MachineValue} from './model';

/**
 * Presentation-only knowledge of the documented Avaritia 1.7.10 compressor.
 * In this API, the second argument is the total number of input items
 * consumed; the input stack's count is ignored. Never infer this relationship
 * from a slot label such as "Кол-во" or from a generic machine name.
 */
export type CompressorQuantity={inputId:string;outputId:string;amountId:string};
const reference='\\{\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*\\}';
const signature=new RegExp('^\\s*(?:mods\\.avaritia\\.Compressor\\.remove\\(\\s*'+reference+'\\s*\\)\\s*;\\s*)?mods\\.avaritia\\.Compressor\\.add\\(\\s*'+reference+'\\s*,\\s*'+reference+'\\s*,\\s*'+reference+'(?:\\s*,\\s*(?:true|false))?\\s*\\)\\s*;?\\s*$');
export const consumptionLabel='Требуется исходных предметов, шт.';
export function compressorQuantity(template:MachineTemplate):CompressorQuantity|null{
  if(template.modId.toLowerCase()!=='avaritia'||!['legacy','custom'].includes(template.adapter.kind))return null;
  const match=signature.exec(template.adapter.template);
  if(!match)return null;
  const [,removedOut,outputId,amountId,inputId]=match;
  if(removedOut&&removedOut!==outputId||new Set([outputId,amountId,inputId]).size!==3)return null;
  const input=template.slots.find(s=>s.id===inputId),output=template.slots.find(s=>s.id===outputId),amount=template.slots.find(s=>s.id===amountId);
  if(input?.type!=='item'||input.role!=='input'||output?.type!=='item'||output.role!=='output'||amount?.type!=='number'||amount.role!=='parameter')return null;
  return {inputId,outputId,amountId};
}
export function displayedRecipeSlots(template:MachineTemplate,role:MachineSlotRole,quantity:CompressorQuantity|null):MachineSlot[]{
  const result=template.slots.filter(s=>s.role===role&&s.id!==quantity?.amountId);
  if(role==='input'&&quantity){
    const amount=template.slots.find(s=>s.id===quantity.amountId);
    if(amount){const index=result.findIndex(s=>s.id===quantity.inputId);result.splice(index+1,0,amount)}
  }
  return result;
}
export function recipeSlotLabel(slot:MachineSlot,quantity:CompressorQuantity|null):string{
  return slot.id===quantity?.amountId?consumptionLabel:slot.label;
}
export function recipeSlotRequired(slot:MachineSlot,quantity:CompressorQuantity|null):boolean{
  return slot.required||!!(quantity&&[quantity.inputId,quantity.outputId,quantity.amountId].includes(slot.id));
}
export function displayedRecipeMissingSlots(template:MachineTemplate,values:Record<string,MachineValue>,quantity:CompressorQuantity|null):MachineSlot[]{
  if(!quantity)return missingRecipeSlots(template,values);
  return missingRecipeSlots({...template,slots:template.slots.map(slot=>({...slot,required:recipeSlotRequired(slot,quantity)}))},values);
}
export function stackQuantityLabel(role:MachineSlotRole):string{
  return role==='input'?'Расход, шт.':role==='output'?'Выход, шт.':'Количество, шт.';
}
export function presentedRecipeValue(slot:MachineSlot,value:MachineValue|undefined,quantity:CompressorQuantity|null,name?:(raw:string)=>string|null):string{
  if(slot.id===quantity?.inputId&&isStack(value))return valueLabel({...value,count:1},name);
  if(slot.id===quantity?.outputId&&isStack(value))return valueLabel({...value,count:1},name)+' ×'+value.count;
  if(slot.id===quantity?.amountId&&typeof value==='number')return value.toLocaleString('ru-RU')+' шт.';
  return valueLabel(value,name);
}
