// ÜRETİLDİ — elle düzenlemeyin. Üretici: gateway/scripts/isci-sema.mjs (`npm run isci-sema`); kaynak: contract/schemas/*.schema.json.
// İşçi istek gövdesi doğrulayıcıları (Ajv standalone: Workers dinamik kod üretimine izin vermez). Her dışa aktarım `islemler.<kaynak>.<islem>` içindir:
// `<kaynak>__<islem>(govde): boolean`. Şema değişirse yeniden üretilip commit edilmelidir (test: sema.test.ts `uretilen_dogrulayici_guncel`).
"use strict";
const __bicimler = {
  date: {
    type: "string",
    validate(s) {
      const e = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(s);
      if (e === null) return false;
      const y = Number(e[1]), m = Number(e[2]), d = Number(e[3]);
      if (m < 1 || m > 12 || d < 1) return false;
      const artik = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
      return d <= (m === 2 ? (artik ? 29 : 28) : m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31);
    },
  },
};
export const aym__ara = validate148;
const schema236 = {"description":"AYM karar arama gövdesi = adaptör `ara` parametreleri. tip tam olarak NormDenetimi ya da BireyselBasvuru olmalıdır. sorgu verilirse kırpıldıktan sonra boş olmamalı ve ≤ 250 karakter olmalıdır (üst sınırı adaptör denetler: ayristirma/gecersiz_sorgu). basvuru_no yalnız BireyselBasvuru ile; esas_no ve karar_no yalnız NormDenetimi ile verilebilir (aksi halde adaptör ayristirma/gecersiz_parametre verir). Numaralar `YYYY/N` ya da `YYYY-N` biçimindedir (boşluk yok) ve kaynağa `YYYY/N` olarak gider. sayfa 1 tabanlıdır; boyut 100'ü aşarsa adaptör kırpar ve boyut_kirpildi verir (reddetmez).","type":"object","additionalProperties":false,"required":["tip"],"properties":{"tip":{"enum":["NormDenetimi","BireyselBasvuru"]},"sorgu":{"type":"string","pattern":"\\S"},"basvuru_no":{"type":"string","pattern":"^[0-9]{4}[/-][0-9]{1,9}$"},"esas_no":{"type":"string","pattern":"^[0-9]{4}[/-][0-9]{1,9}$"},"karar_no":{"type":"string","pattern":"^[0-9]{4}[/-][0-9]{1,9}$"},"sayfa":{"type":"integer","minimum":1},"boyut":{"type":"integer","minimum":1}},"allOf":[{"if":{"properties":{"tip":{"const":"NormDenetimi"}},"required":["tip"]},"then":{"not":{"required":["basvuru_no"]}}},{"if":{"properties":{"tip":{"const":"BireyselBasvuru"}},"required":["tip"]},"then":{"not":{"anyOf":[{"required":["esas_no"]},{"required":["karar_no"]}]}}}]};
const pattern8 = new RegExp("\\S", "u");
const pattern101 = new RegExp("^[0-9]{4}[/-][0-9]{1,9}$", "u");

function validate148(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate148.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
const _errs2 = errors;
let valid1 = true;
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.tip === undefined) && (missing0 = "tip")){
const err0 = {};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
else {
if(data.tip !== undefined){
if("NormDenetimi" !== data.tip){
const err1 = {};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
}
}
var _valid0 = _errs3 === errors;
errors = _errs2;
if(vErrors !== null){
if(_errs2){
vErrors.length = _errs2;
}
else {
vErrors = null;
}
}
if(_valid0){
const _errs5 = errors;
const _errs6 = errors;
const _errs7 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if((data.basvuru_no === undefined) && (missing1 = "basvuru_no")){
const err2 = {};
if(vErrors === null){
vErrors = [err2];
}
else {
vErrors.push(err2);
}
errors++;
}
}
var valid3 = _errs7 === errors;
if(valid3){
validate148.errors = [{instancePath,schemaPath:"#/allOf/0/then/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs6;
if(vErrors !== null){
if(_errs6){
vErrors.length = _errs6;
}
else {
vErrors = null;
}
}
}
var _valid0 = _errs5 === errors;
valid1 = _valid0;
}
if(!valid1){
const err3 = {instancePath,schemaPath:"#/allOf/0/if",keyword:"if",params:{failingKeyword: "then"},message:"must match \"then\" schema"};
if(vErrors === null){
vErrors = [err3];
}
else {
vErrors.push(err3);
}
errors++;
validate148.errors = vErrors;
return false;
}
var valid0 = _errs1 === errors;
if(valid0){
const _errs8 = errors;
const _errs9 = errors;
let valid4 = true;
const _errs10 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing2;
if((data.tip === undefined) && (missing2 = "tip")){
const err4 = {};
if(vErrors === null){
vErrors = [err4];
}
else {
vErrors.push(err4);
}
errors++;
}
else {
if(data.tip !== undefined){
if("BireyselBasvuru" !== data.tip){
const err5 = {};
if(vErrors === null){
vErrors = [err5];
}
else {
vErrors.push(err5);
}
errors++;
}
}
}
}
var _valid1 = _errs10 === errors;
errors = _errs9;
if(vErrors !== null){
if(_errs9){
vErrors.length = _errs9;
}
else {
vErrors = null;
}
}
if(_valid1){
const _errs12 = errors;
const _errs13 = errors;
const _errs14 = errors;
const _errs15 = errors;
let valid7 = false;
const _errs16 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing3;
if((data.esas_no === undefined) && (missing3 = "esas_no")){
const err6 = {};
if(vErrors === null){
vErrors = [err6];
}
else {
vErrors.push(err6);
}
errors++;
}
}
var _valid2 = _errs16 === errors;
valid7 = valid7 || _valid2;
const _errs17 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing4;
if((data.karar_no === undefined) && (missing4 = "karar_no")){
const err7 = {};
if(vErrors === null){
vErrors = [err7];
}
else {
vErrors.push(err7);
}
errors++;
}
}
var _valid2 = _errs17 === errors;
valid7 = valid7 || _valid2;
if(!valid7){
const err8 = {};
if(vErrors === null){
vErrors = [err8];
}
else {
vErrors.push(err8);
}
errors++;
}
else {
errors = _errs15;
if(vErrors !== null){
if(_errs15){
vErrors.length = _errs15;
}
else {
vErrors = null;
}
}
}
var valid6 = _errs14 === errors;
if(valid6){
validate148.errors = [{instancePath,schemaPath:"#/allOf/1/then/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs13;
if(vErrors !== null){
if(_errs13){
vErrors.length = _errs13;
}
else {
vErrors = null;
}
}
}
var _valid1 = _errs12 === errors;
valid4 = _valid1;
}
if(!valid4){
const err9 = {instancePath,schemaPath:"#/allOf/1/if",keyword:"if",params:{failingKeyword: "then"},message:"must match \"then\" schema"};
if(vErrors === null){
vErrors = [err9];
}
else {
vErrors.push(err9);
}
errors++;
validate148.errors = vErrors;
return false;
}
var valid0 = _errs8 === errors;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing5;
if((data.tip === undefined) && (missing5 = "tip")){
validate148.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing5},message:"must have required property '"+missing5+"'"}];
return false;
}
else {
const _errs18 = errors;
for(const key0 in data){
if(!(((((((key0 === "tip") || (key0 === "sorgu")) || (key0 === "basvuru_no")) || (key0 === "esas_no")) || (key0 === "karar_no")) || (key0 === "sayfa")) || (key0 === "boyut"))){
validate148.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs18 === errors){
if(data.tip !== undefined){
let data2 = data.tip;
const _errs19 = errors;
if(!((data2 === "NormDenetimi") || (data2 === "BireyselBasvuru"))){
validate148.errors = [{instancePath:instancePath+"/tip",schemaPath:"#/properties/tip/enum",keyword:"enum",params:{allowedValues: schema236.properties.tip.enum},message:"must be equal to one of the allowed values"}];
return false;
}
var valid8 = _errs19 === errors;
}
else {
var valid8 = true;
}
if(valid8){
if(data.sorgu !== undefined){
let data3 = data.sorgu;
const _errs20 = errors;
if(errors === _errs20){
if(typeof data3 === "string"){
if(!pattern8.test(data3)){
validate148.errors = [{instancePath:instancePath+"/sorgu",schemaPath:"#/properties/sorgu/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""}];
return false;
}
}
else {
validate148.errors = [{instancePath:instancePath+"/sorgu",schemaPath:"#/properties/sorgu/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid8 = _errs20 === errors;
}
else {
var valid8 = true;
}
if(valid8){
if(data.basvuru_no !== undefined){
let data4 = data.basvuru_no;
const _errs22 = errors;
if(errors === _errs22){
if(typeof data4 === "string"){
if(!pattern101.test(data4)){
validate148.errors = [{instancePath:instancePath+"/basvuru_no",schemaPath:"#/properties/basvuru_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}[/-][0-9]{1,9}$"},message:"must match pattern \""+"^[0-9]{4}[/-][0-9]{1,9}$"+"\""}];
return false;
}
}
else {
validate148.errors = [{instancePath:instancePath+"/basvuru_no",schemaPath:"#/properties/basvuru_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid8 = _errs22 === errors;
}
else {
var valid8 = true;
}
if(valid8){
if(data.esas_no !== undefined){
let data5 = data.esas_no;
const _errs24 = errors;
if(errors === _errs24){
if(typeof data5 === "string"){
if(!pattern101.test(data5)){
validate148.errors = [{instancePath:instancePath+"/esas_no",schemaPath:"#/properties/esas_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}[/-][0-9]{1,9}$"},message:"must match pattern \""+"^[0-9]{4}[/-][0-9]{1,9}$"+"\""}];
return false;
}
}
else {
validate148.errors = [{instancePath:instancePath+"/esas_no",schemaPath:"#/properties/esas_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid8 = _errs24 === errors;
}
else {
var valid8 = true;
}
if(valid8){
if(data.karar_no !== undefined){
let data6 = data.karar_no;
const _errs26 = errors;
if(errors === _errs26){
if(typeof data6 === "string"){
if(!pattern101.test(data6)){
validate148.errors = [{instancePath:instancePath+"/karar_no",schemaPath:"#/properties/karar_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}[/-][0-9]{1,9}$"},message:"must match pattern \""+"^[0-9]{4}[/-][0-9]{1,9}$"+"\""}];
return false;
}
}
else {
validate148.errors = [{instancePath:instancePath+"/karar_no",schemaPath:"#/properties/karar_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid8 = _errs26 === errors;
}
else {
var valid8 = true;
}
if(valid8){
if(data.sayfa !== undefined){
let data7 = data.sayfa;
const _errs28 = errors;
if(!(((typeof data7 == "number") && (!(data7 % 1) && !isNaN(data7))) && (isFinite(data7)))){
validate148.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs28){
if((typeof data7 == "number") && (isFinite(data7))){
if(data7 < 1 || isNaN(data7)){
validate148.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid8 = _errs28 === errors;
}
else {
var valid8 = true;
}
if(valid8){
if(data.boyut !== undefined){
let data8 = data.boyut;
const _errs30 = errors;
if(!(((typeof data8 == "number") && (!(data8 % 1) && !isNaN(data8))) && (isFinite(data8)))){
validate148.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs30){
if((typeof data8 == "number") && (isFinite(data8))){
if(data8 < 1 || isNaN(data8)){
validate148.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid8 = _errs30 === errors;
}
else {
var valid8 = true;
}
}
}
}
}
}
}
}
}
}
else {
validate148.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate148.errors = vErrors;
return errors === 0;
}
validate148.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const aym__getir = validate149;
const schema237 = {"description":"AYM karar metni gövdesi = adaptör `getir` parametreleri. uuid bir arama sonucundaki karar kimliğidir (`aym:<tip>:<uuid>`'den ayrıştırılır); üretilmez. Yanıt öğesinin id'si istenenden farklıysa ya da yoksa adaptör ayristirma/kimlik_uyusmazligi verir (başka kararın metni dönmez).","type":"object","additionalProperties":false,"required":["tip","uuid"],"properties":{"tip":{"enum":["NormDenetimi","BireyselBasvuru"]},"uuid":{"type":"string","pattern":"^[A-Za-z0-9-]{1,64}$"}}};
const pattern104 = new RegExp("^[A-Za-z0-9-]{1,64}$", "u");

function validate149(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate149.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if(((data.tip === undefined) && (missing0 = "tip")) || ((data.uuid === undefined) && (missing0 = "uuid"))){
validate149.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "tip") || (key0 === "uuid"))){
validate149.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.tip !== undefined){
let data0 = data.tip;
const _errs2 = errors;
if(!((data0 === "NormDenetimi") || (data0 === "BireyselBasvuru"))){
validate149.errors = [{instancePath:instancePath+"/tip",schemaPath:"#/properties/tip/enum",keyword:"enum",params:{allowedValues: schema237.properties.tip.enum},message:"must be equal to one of the allowed values"}];
return false;
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.uuid !== undefined){
let data1 = data.uuid;
const _errs3 = errors;
if(errors === _errs3){
if(typeof data1 === "string"){
if(!pattern104.test(data1)){
validate149.errors = [{instancePath:instancePath+"/uuid",schemaPath:"#/properties/uuid/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9-]{1,64}$"+"\""}];
return false;
}
}
else {
validate149.errors = [{instancePath:instancePath+"/uuid",schemaPath:"#/properties/uuid/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs3 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
else {
validate149.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate149.errors = vErrors;
return errors === 0;
}
validate149.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__ara = validate150;
const schema238 = {"description":"Bedesten içtihat arama gövdesi = adaptör `ara` parametreleri. phrase ve birim_adi yalnız boşluktan oluşursa yok sayılır; boyut 100'ü aşarsa adaptör kırpar ve boyut_kirpildi uyarısı verir (reddetmez). Tarihler YYYY-AA-GG; tek taraflı verilirse adaptör diğer ucu tamamlar.","type":"object","additionalProperties":false,"required":["turler"],"properties":{"turler":{"type":"array","minItems":1,"items":{"type":"string","pattern":"\\S"},"description":"Bedesten itemType değerleri (YARGITAYKARARI, KYB, DANISTAYKARAR, YERELHUKUK, ISTINAFHUKUK)."},"phrase":{"type":"string"},"birim_adi":{"type":"string"},"tarih_bas":{"$ref":"zarf.schema.json#/$defs/Tarih"},"tarih_bit":{"$ref":"zarf.schema.json#/$defs/Tarih"},"esas_yil":{"type":"integer","minimum":1},"esas_sira":{"type":"integer","minimum":1},"karar_yil":{"type":"integer","minimum":1},"karar_sira":{"type":"integer","minimum":1},"sayfa":{"type":"integer","minimum":1},"boyut":{"type":"integer","minimum":1}}};
const schema43 = {"description":"YYYY-AA-GG.","type":"string","pattern":"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$","format":"date"};
const func1 = Object.prototype.hasOwnProperty;
const pattern7 = new RegExp("^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$", "u");
const formats0 = __bicimler.date;

function validate150(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate150.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.turler === undefined) && (missing0 = "turler")){
validate150.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(func1.call(schema238.properties, key0))){
validate150.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.turler !== undefined){
let data0 = data.turler;
const _errs2 = errors;
if(errors === _errs2){
if(Array.isArray(data0)){
if(data0.length < 1){
validate150.errors = [{instancePath:instancePath+"/turler",schemaPath:"#/properties/turler/minItems",keyword:"minItems",params:{limit: 1},message:"must NOT have fewer than 1 items"}];
return false;
}
else {
var valid1 = true;
const len0 = data0.length;
for(let i0=0; i0<len0; i0++){
let data1 = data0[i0];
const _errs4 = errors;
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern8.test(data1)){
validate150.errors = [{instancePath:instancePath+"/turler/" + i0,schemaPath:"#/properties/turler/items/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""}];
return false;
}
}
else {
validate150.errors = [{instancePath:instancePath+"/turler/" + i0,schemaPath:"#/properties/turler/items/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid1 = _errs4 === errors;
if(!valid1){
break;
}
}
}
}
else {
validate150.errors = [{instancePath:instancePath+"/turler",schemaPath:"#/properties/turler/type",keyword:"type",params:{type: "array"},message:"must be array"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.phrase !== undefined){
const _errs6 = errors;
if(typeof data.phrase !== "string"){
validate150.errors = [{instancePath:instancePath+"/phrase",schemaPath:"#/properties/phrase/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
var valid0 = _errs6 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.birim_adi !== undefined){
const _errs8 = errors;
if(typeof data.birim_adi !== "string"){
validate150.errors = [{instancePath:instancePath+"/birim_adi",schemaPath:"#/properties/birim_adi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
var valid0 = _errs8 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tarih_bas !== undefined){
let data4 = data.tarih_bas;
const _errs10 = errors;
const _errs11 = errors;
if(errors === _errs11){
if(errors === _errs11){
if(typeof data4 === "string"){
if(!pattern7.test(data4)){
validate150.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data4))){
validate150.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate150.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid0 = _errs10 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tarih_bit !== undefined){
let data5 = data.tarih_bit;
const _errs13 = errors;
const _errs14 = errors;
if(errors === _errs14){
if(errors === _errs14){
if(typeof data5 === "string"){
if(!pattern7.test(data5)){
validate150.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data5))){
validate150.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate150.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid0 = _errs13 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.esas_yil !== undefined){
let data6 = data.esas_yil;
const _errs16 = errors;
if(!(((typeof data6 == "number") && (!(data6 % 1) && !isNaN(data6))) && (isFinite(data6)))){
validate150.errors = [{instancePath:instancePath+"/esas_yil",schemaPath:"#/properties/esas_yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs16){
if((typeof data6 == "number") && (isFinite(data6))){
if(data6 < 1 || isNaN(data6)){
validate150.errors = [{instancePath:instancePath+"/esas_yil",schemaPath:"#/properties/esas_yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs16 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.esas_sira !== undefined){
let data7 = data.esas_sira;
const _errs18 = errors;
if(!(((typeof data7 == "number") && (!(data7 % 1) && !isNaN(data7))) && (isFinite(data7)))){
validate150.errors = [{instancePath:instancePath+"/esas_sira",schemaPath:"#/properties/esas_sira/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs18){
if((typeof data7 == "number") && (isFinite(data7))){
if(data7 < 1 || isNaN(data7)){
validate150.errors = [{instancePath:instancePath+"/esas_sira",schemaPath:"#/properties/esas_sira/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs18 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.karar_yil !== undefined){
let data8 = data.karar_yil;
const _errs20 = errors;
if(!(((typeof data8 == "number") && (!(data8 % 1) && !isNaN(data8))) && (isFinite(data8)))){
validate150.errors = [{instancePath:instancePath+"/karar_yil",schemaPath:"#/properties/karar_yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs20){
if((typeof data8 == "number") && (isFinite(data8))){
if(data8 < 1 || isNaN(data8)){
validate150.errors = [{instancePath:instancePath+"/karar_yil",schemaPath:"#/properties/karar_yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs20 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.karar_sira !== undefined){
let data9 = data.karar_sira;
const _errs22 = errors;
if(!(((typeof data9 == "number") && (!(data9 % 1) && !isNaN(data9))) && (isFinite(data9)))){
validate150.errors = [{instancePath:instancePath+"/karar_sira",schemaPath:"#/properties/karar_sira/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs22){
if((typeof data9 == "number") && (isFinite(data9))){
if(data9 < 1 || isNaN(data9)){
validate150.errors = [{instancePath:instancePath+"/karar_sira",schemaPath:"#/properties/karar_sira/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs22 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayfa !== undefined){
let data10 = data.sayfa;
const _errs24 = errors;
if(!(((typeof data10 == "number") && (!(data10 % 1) && !isNaN(data10))) && (isFinite(data10)))){
validate150.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs24){
if((typeof data10 == "number") && (isFinite(data10))){
if(data10 < 1 || isNaN(data10)){
validate150.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs24 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.boyut !== undefined){
let data11 = data.boyut;
const _errs26 = errors;
if(!(((typeof data11 == "number") && (!(data11 % 1) && !isNaN(data11))) && (isFinite(data11)))){
validate150.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs26){
if((typeof data11 == "number") && (isFinite(data11))){
if(data11 < 1 || isNaN(data11)){
validate150.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs26 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
}
}
}
}
}
}
}
}
else {
validate150.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate150.errors = vErrors;
return errors === 0;
}
validate150.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__gerekce_getir = validate151;
const schema241 = {"description":"Bedesten gerekçe metni gövdesi = adaptör `gerekce_getir` parametreleri (getGerekceContent). gerekce_id MevzuatKunye.gerekce_id'dir ve dolu, geçerli bir kimlik olmalıdır: şema null ve \"\" değerlerini reddeder. Kayıtta gerekce_id yoksa kapı bu çağrıyı hiç yapmaz. Adaptörün ayristirma/gerekce_yok hatası (boş ya da boşluktan ibaret id, kaynağa gitmeden) yalnız adaptörün doğrudan çağrılmasına karşı bir korumadır; tel üzerinden bu yola girilmez.","type":"object","additionalProperties":false,"required":["gerekce_id"],"properties":{"gerekce_id":{"type":"string","pattern":"^[A-Za-z0-9_-]{1,64}$"}}};
const pattern108 = new RegExp("^[A-Za-z0-9_-]{1,64}$", "u");

function validate151(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate151.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.gerekce_id === undefined) && (missing0 = "gerekce_id")){
validate151.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "gerekce_id")){
validate151.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.gerekce_id !== undefined){
let data0 = data.gerekce_id;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern108.test(data0)){
validate151.errors = [{instancePath:instancePath+"/gerekce_id",schemaPath:"#/properties/gerekce_id/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9_-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9_-]{1,64}$"+"\""}];
return false;
}
}
else {
validate151.errors = [{instancePath:instancePath+"/gerekce_id",schemaPath:"#/properties/gerekce_id/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate151.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate151.errors = vErrors;
return errors === 0;
}
validate151.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__getir = validate152;
const schema242 = {"description":"Bedesten karar metni gövdesi = adaptör `getir` parametreleri. document_id bir aramadan gelmelidir; üretilmez ve sırayla taranmaz.","type":"object","additionalProperties":false,"required":["document_id"],"properties":{"document_id":{"type":"string","pattern":"^[A-Za-z0-9_-]{1,64}$"}}};

function validate152(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate152.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.document_id === undefined) && (missing0 = "document_id")){
validate152.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "document_id")){
validate152.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.document_id !== undefined){
let data0 = data.document_id;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern108.test(data0)){
validate152.errors = [{instancePath:instancePath+"/document_id",schemaPath:"#/properties/document_id/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9_-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9_-]{1,64}$"+"\""}];
return false;
}
}
else {
validate152.errors = [{instancePath:instancePath+"/document_id",schemaPath:"#/properties/document_id/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate152.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate152.errors = vErrors;
return errors === 0;
}
validate152.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__madde_agaci = validate153;
const schema243 = {"description":"Bedesten madde ağacı gövdesi = adaptör `madde_agaci` parametreleri. mevzuat_id bir mevzuat_ara sonucundaki mevzuatId'dir (kimlik `bedesten_mevzuat:<mevzuatId>`'den ayrıştırılır).","type":"object","additionalProperties":false,"required":["mevzuat_id"],"properties":{"mevzuat_id":{"type":"string","pattern":"^[A-Za-z0-9_-]{1,64}$"}}};

function validate153(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate153.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.mevzuat_id === undefined) && (missing0 = "mevzuat_id")){
validate153.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "mevzuat_id")){
validate153.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.mevzuat_id !== undefined){
let data0 = data.mevzuat_id;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern108.test(data0)){
validate153.errors = [{instancePath:instancePath+"/mevzuat_id",schemaPath:"#/properties/mevzuat_id/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9_-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9_-]{1,64}$"+"\""}];
return false;
}
}
else {
validate153.errors = [{instancePath:instancePath+"/mevzuat_id",schemaPath:"#/properties/mevzuat_id/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate153.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate153.errors = vErrors;
return errors === 0;
}
validate153.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__madde_getir = validate154;
const schema244 = {"description":"Bedesten madde metni gövdesi = adaptör `madde_getir` parametreleri (getDocumentContent, documentType MADDE). madde_id madde_agaci sonucundan gelir; üretilmez.","type":"object","additionalProperties":false,"required":["madde_id"],"properties":{"madde_id":{"type":"string","pattern":"^[A-Za-z0-9_-]{1,64}$"}}};

function validate154(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate154.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.madde_id === undefined) && (missing0 = "madde_id")){
validate154.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "madde_id")){
validate154.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.madde_id !== undefined){
let data0 = data.madde_id;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern108.test(data0)){
validate154.errors = [{instancePath:instancePath+"/madde_id",schemaPath:"#/properties/madde_id/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9_-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9_-]{1,64}$"+"\""}];
return false;
}
}
else {
validate154.errors = [{instancePath:instancePath+"/madde_id",schemaPath:"#/properties/madde_id/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate154.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate154.errors = vErrors;
return errors === 0;
}
validate154.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__mevzuat_ara = validate155;
const schema245 = {"description":"Bedesten mevzuat arama gövdesi = adaptör `mevzuat_ara` parametreleri. Hiçbir süzgeç verilmezse hepsini listeler (sayfalamayı sunucu yapar). phrase ve ad yalnız boşluktan oluşursa yok sayılır; boyut 20'yi aşarsa adaptör kırpar ve boyut_kirpildi uyarısı verir (reddetmez). Boş alanlar atlanır (null gönderilmez).","type":"object","additionalProperties":false,"properties":{"phrase":{"type":"string","description":"Ada ve belge metnine bakar; her sözcük zorunludur."},"ad":{"type":"string","description":"Yalnız mevzuat adına bakar (mevzuatAdi); sözcükler yan yana ve sırayla aranır."},"mevzuat_no":{"type":"string","pattern":"^[0-9]{1,12}$","description":"Yalnız ASCII rakam dizisi (ör. kanun numarası 6698)."},"turler":{"type":"array","minItems":1,"items":{"type":"string","pattern":"\\S"},"description":"Kaynağın mevzuat türü değerleri (mevzuatTurList). Alan adı ve değerleri Task 3 canlı ölçümüyle doğrulanır."},"sayfa":{"type":"integer","minimum":1},"boyut":{"type":"integer","minimum":1}}};
const pattern112 = new RegExp("^[0-9]{1,12}$", "u");

function validate155(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate155.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs1 = errors;
for(const key0 in data){
if(!((((((key0 === "phrase") || (key0 === "ad")) || (key0 === "mevzuat_no")) || (key0 === "turler")) || (key0 === "sayfa")) || (key0 === "boyut"))){
validate155.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.phrase !== undefined){
const _errs2 = errors;
if(typeof data.phrase !== "string"){
validate155.errors = [{instancePath:instancePath+"/phrase",schemaPath:"#/properties/phrase/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.ad !== undefined){
const _errs4 = errors;
if(typeof data.ad !== "string"){
validate155.errors = [{instancePath:instancePath+"/ad",schemaPath:"#/properties/ad/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.mevzuat_no !== undefined){
let data2 = data.mevzuat_no;
const _errs6 = errors;
if(errors === _errs6){
if(typeof data2 === "string"){
if(!pattern112.test(data2)){
validate155.errors = [{instancePath:instancePath+"/mevzuat_no",schemaPath:"#/properties/mevzuat_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{1,12}$"},message:"must match pattern \""+"^[0-9]{1,12}$"+"\""}];
return false;
}
}
else {
validate155.errors = [{instancePath:instancePath+"/mevzuat_no",schemaPath:"#/properties/mevzuat_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs6 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.turler !== undefined){
let data3 = data.turler;
const _errs8 = errors;
if(errors === _errs8){
if(Array.isArray(data3)){
if(data3.length < 1){
validate155.errors = [{instancePath:instancePath+"/turler",schemaPath:"#/properties/turler/minItems",keyword:"minItems",params:{limit: 1},message:"must NOT have fewer than 1 items"}];
return false;
}
else {
var valid1 = true;
const len0 = data3.length;
for(let i0=0; i0<len0; i0++){
let data4 = data3[i0];
const _errs10 = errors;
if(errors === _errs10){
if(typeof data4 === "string"){
if(!pattern8.test(data4)){
validate155.errors = [{instancePath:instancePath+"/turler/" + i0,schemaPath:"#/properties/turler/items/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""}];
return false;
}
}
else {
validate155.errors = [{instancePath:instancePath+"/turler/" + i0,schemaPath:"#/properties/turler/items/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid1 = _errs10 === errors;
if(!valid1){
break;
}
}
}
}
else {
validate155.errors = [{instancePath:instancePath+"/turler",schemaPath:"#/properties/turler/type",keyword:"type",params:{type: "array"},message:"must be array"}];
return false;
}
}
var valid0 = _errs8 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayfa !== undefined){
let data5 = data.sayfa;
const _errs12 = errors;
if(!(((typeof data5 == "number") && (!(data5 % 1) && !isNaN(data5))) && (isFinite(data5)))){
validate155.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs12){
if((typeof data5 == "number") && (isFinite(data5))){
if(data5 < 1 || isNaN(data5)){
validate155.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs12 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.boyut !== undefined){
let data6 = data.boyut;
const _errs14 = errors;
if(!(((typeof data6 == "number") && (!(data6 % 1) && !isNaN(data6))) && (isFinite(data6)))){
validate155.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs14){
if((typeof data6 == "number") && (isFinite(data6))){
if(data6 < 1 || isNaN(data6)){
validate155.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs14 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
}
}
else {
validate155.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate155.errors = vErrors;
return errors === 0;
}
validate155.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__mevzuat_metni = validate156;
const schema246 = {"description":"Bedesten mevzuat metni gövdesi = adaptör `mevzuat_metni` parametreleri (getDocumentContent, documentType MEVZUAT).","type":"object","additionalProperties":false,"required":["mevzuat_id"],"properties":{"mevzuat_id":{"type":"string","pattern":"^[A-Za-z0-9_-]{1,64}$"}}};

function validate156(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate156.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.mevzuat_id === undefined) && (missing0 = "mevzuat_id")){
validate156.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "mevzuat_id")){
validate156.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.mevzuat_id !== undefined){
let data0 = data.mevzuat_id;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern108.test(data0)){
validate156.errors = [{instancePath:instancePath+"/mevzuat_id",schemaPath:"#/properties/mevzuat_id/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9_-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9_-]{1,64}$"+"\""}];
return false;
}
}
else {
validate156.errors = [{instancePath:instancePath+"/mevzuat_id",schemaPath:"#/properties/mevzuat_id/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate156.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate156.errors = vErrors;
return errors === 0;
}
validate156.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const bedesten__mevzuat_turleri = validate157;
const schema247 = {"description":"Bedesten mevzuat türleri gövdesi = adaptör `mevzuat_turleri` parametreleri (POST /mevzuat/mevzuatTypes): parametre yoktur, gövde boş nesnedir. Yanıt serbest nesnedir: {turler: [{kod, count, last_operation_date}], uyarilar}. Günlük değişiklik takibi (gateway/src/arsiv/takip.ts) bir türün değişip değişmediğini bununla anlar. DOĞRULANMADI: ölçülen yanıtta yalnız `count` vardır (docs/olcum/2026-12-mevzuat-turleri.json); `lastOperationDate` ölçülmedi, yoksa last_operation_date null döner.","type":"object","additionalProperties":false,"properties":{}};

function validate157(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate157.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
for(const key0 in data){
validate157.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
else {
validate157.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate157.errors = vErrors;
return errors === 0;
}
validate157.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const hudoc__ara = validate158;
const schema248 = {"description":"AİHM araması: metin, basvuru (N/YY) ya da davali (kanarya listesi); tarih aralığı YYYY-AA-GG.","type":"object","additionalProperties":false,"properties":{"metin":{"type":"string","pattern":"^[\\s\\S]{1,250}(?![\\s\\S])"},"basvuru":{"type":"array","minItems":1,"maxItems":20,"items":{"type":"string","pattern":"^[0-9]{1,6}/[0-9]{2}(?![\\s\\S])"}},"davali":{"type":"string","pattern":"^[A-Z]{3}(?![\\s\\S])"},"tarih_bas":{"type":"string","format":"date"},"tarih_bit":{"type":"string","format":"date"},"sayfa":{"type":"integer","minimum":1,"maximum":100},"boyut":{"type":"integer","minimum":1,"maximum":100}}};
const pattern115 = new RegExp("^[\\s\\S]{1,250}(?![\\s\\S])", "u");
const pattern116 = new RegExp("^[0-9]{1,6}/[0-9]{2}(?![\\s\\S])", "u");
const pattern117 = new RegExp("^[A-Z]{3}(?![\\s\\S])", "u");

function validate158(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate158.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs1 = errors;
for(const key0 in data){
if(!(((((((key0 === "metin") || (key0 === "basvuru")) || (key0 === "davali")) || (key0 === "tarih_bas")) || (key0 === "tarih_bit")) || (key0 === "sayfa")) || (key0 === "boyut"))){
validate158.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.metin !== undefined){
let data0 = data.metin;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern115.test(data0)){
validate158.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,250}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,250}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate158.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.basvuru !== undefined){
let data1 = data.basvuru;
const _errs4 = errors;
if(errors === _errs4){
if(Array.isArray(data1)){
if(data1.length > 20){
validate158.errors = [{instancePath:instancePath+"/basvuru",schemaPath:"#/properties/basvuru/maxItems",keyword:"maxItems",params:{limit: 20},message:"must NOT have more than 20 items"}];
return false;
}
else {
if(data1.length < 1){
validate158.errors = [{instancePath:instancePath+"/basvuru",schemaPath:"#/properties/basvuru/minItems",keyword:"minItems",params:{limit: 1},message:"must NOT have fewer than 1 items"}];
return false;
}
else {
var valid1 = true;
const len0 = data1.length;
for(let i0=0; i0<len0; i0++){
let data2 = data1[i0];
const _errs6 = errors;
if(errors === _errs6){
if(typeof data2 === "string"){
if(!pattern116.test(data2)){
validate158.errors = [{instancePath:instancePath+"/basvuru/" + i0,schemaPath:"#/properties/basvuru/items/pattern",keyword:"pattern",params:{pattern: "^[0-9]{1,6}/[0-9]{2}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{1,6}/[0-9]{2}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate158.errors = [{instancePath:instancePath+"/basvuru/" + i0,schemaPath:"#/properties/basvuru/items/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid1 = _errs6 === errors;
if(!valid1){
break;
}
}
}
}
}
else {
validate158.errors = [{instancePath:instancePath+"/basvuru",schemaPath:"#/properties/basvuru/type",keyword:"type",params:{type: "array"},message:"must be array"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.davali !== undefined){
let data3 = data.davali;
const _errs8 = errors;
if(errors === _errs8){
if(typeof data3 === "string"){
if(!pattern117.test(data3)){
validate158.errors = [{instancePath:instancePath+"/davali",schemaPath:"#/properties/davali/pattern",keyword:"pattern",params:{pattern: "^[A-Z]{3}(?![\\s\\S])"},message:"must match pattern \""+"^[A-Z]{3}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate158.errors = [{instancePath:instancePath+"/davali",schemaPath:"#/properties/davali/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs8 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tarih_bas !== undefined){
let data4 = data.tarih_bas;
const _errs10 = errors;
if(errors === _errs10){
if(errors === _errs10){
if(typeof data4 === "string"){
if(!(formats0.validate(data4))){
validate158.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"#/properties/tarih_bas/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
else {
validate158.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"#/properties/tarih_bas/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid0 = _errs10 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tarih_bit !== undefined){
let data5 = data.tarih_bit;
const _errs12 = errors;
if(errors === _errs12){
if(errors === _errs12){
if(typeof data5 === "string"){
if(!(formats0.validate(data5))){
validate158.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"#/properties/tarih_bit/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
else {
validate158.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"#/properties/tarih_bit/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid0 = _errs12 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayfa !== undefined){
let data6 = data.sayfa;
const _errs14 = errors;
if(!(((typeof data6 == "number") && (!(data6 % 1) && !isNaN(data6))) && (isFinite(data6)))){
validate158.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs14){
if((typeof data6 == "number") && (isFinite(data6))){
if(data6 > 100 || isNaN(data6)){
validate158.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 100},message:"must be <= 100"}];
return false;
}
else {
if(data6 < 1 || isNaN(data6)){
validate158.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs14 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.boyut !== undefined){
let data7 = data.boyut;
const _errs16 = errors;
if(!(((typeof data7 == "number") && (!(data7 % 1) && !isNaN(data7))) && (isFinite(data7)))){
validate158.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs16){
if((typeof data7 == "number") && (isFinite(data7))){
if(data7 > 100 || isNaN(data7)){
validate158.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/maximum",keyword:"maximum",params:{comparison: "<=", limit: 100},message:"must be <= 100"}];
return false;
}
else {
if(data7 < 1 || isNaN(data7)){
validate158.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs16 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
}
}
}
else {
validate158.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate158.errors = vErrors;
return errors === 0;
}
validate158.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const hudoc__getir = validate159;
const schema249 = {"description":"AİHM kararı, HUDOC itemid'siyle.","type":"object","additionalProperties":false,"required":["itemid"],"properties":{"itemid":{"type":"string","pattern":"^00[0-9]-[0-9]{3,9}(?![\\s\\S])"}}};
const pattern118 = new RegExp("^00[0-9]-[0-9]{3,9}(?![\\s\\S])", "u");

function validate159(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate159.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.itemid === undefined) && (missing0 = "itemid")){
validate159.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "itemid")){
validate159.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.itemid !== undefined){
let data0 = data.itemid;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern118.test(data0)){
validate159.errors = [{instancePath:instancePath+"/itemid",schemaPath:"#/properties/itemid/pattern",keyword:"pattern",params:{pattern: "^00[0-9]-[0-9]{3,9}(?![\\s\\S])"},message:"must match pattern \""+"^00[0-9]-[0-9]{3,9}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate159.errors = [{instancePath:instancePath+"/itemid",schemaPath:"#/properties/itemid/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate159.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate159.errors = vErrors;
return errors === 0;
}
validate159.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const kvkk__ara = validate160;
const schema250 = {"description":"KVKK Kurul karar özetleri arama gövdesi = adaptör `ara` parametreleri. Çağrı başına tam olarak bir istek atılır (TLS köprüsü üzerinden, 1 istek / 5 sn). sorgu verilmezse `/Icerik/5406/kurul-karar-ozetleri[?page=N]` listesi (sayfa başına 10; sıra karar tarihi sırası DEĞİLDİR), verilirse sitenin arama formu (`/search-decision?parent=5406&q=...`; canlıda ölçülmedi) kullanılır. sorgu kırpıldıktan sonra en çok 200 karakterdir (aşarsa ayristirma/gecersiz_sorgu; yalnız boşluktan oluşan sorgu verilmemiş sayılır). yil 1900–2100; yil, tarih_bas ve tarih_bit YALNIZ getirilen sayfadaki sonuçlara uygulanır (istemci_tarafi_suzme uyarısı; sitede tarih süzgeci yoktur). tarih_bas > tarih_bit ayristirma/gecersiz_tarih verir. sayfa 1 tabanlıdır (en çok 200). Sonuçlar o sayfa içinde karar tarihine göre azalan sıralanır. Son sayfadan sonraki sayfa http_400/sayfa_toplamin_otesinde verir. Kayma: bölüm yoksa ayristirma_kaymasi/liste_bolumu_yok; sayfa sonuç gösterirken öğe okunamıyorsa liste_ogeleri_okunamadi; sorgusuz boş ilk sayfa liste_bos. Okunamayan ya da tanınmayan öğe (kısmi kayma) ve okunamayan sayfalama (toplam kesin değil) ayristirma_kaymasi_olasi uyarısıyla bildirilir; sorgulu aramada kanıtsız boş bölüm boş sonuç + aynı uyarıdır (yokluk kanıtı değildir).","type":"object","additionalProperties":false,"properties":{"sorgu":{"type":"string","pattern":"^[\\s\\S]{0,2000}(?![\\s\\S])"},"yil":{"type":"integer","minimum":1900,"maximum":2100},"tarih_bas":{"$ref":"zarf.schema.json#/$defs/Tarih"},"tarih_bit":{"$ref":"zarf.schema.json#/$defs/Tarih"},"sayfa":{"type":"integer","minimum":1,"maximum":200}}};
const pattern119 = new RegExp("^[\\s\\S]{0,2000}(?![\\s\\S])", "u");

function validate160(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate160.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs1 = errors;
for(const key0 in data){
if(!(((((key0 === "sorgu") || (key0 === "yil")) || (key0 === "tarih_bas")) || (key0 === "tarih_bit")) || (key0 === "sayfa"))){
validate160.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.sorgu !== undefined){
let data0 = data.sorgu;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern119.test(data0)){
validate160.errors = [{instancePath:instancePath+"/sorgu",schemaPath:"#/properties/sorgu/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{0,2000}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{0,2000}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate160.errors = [{instancePath:instancePath+"/sorgu",schemaPath:"#/properties/sorgu/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.yil !== undefined){
let data1 = data.yil;
const _errs4 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate160.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs4){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 2100 || isNaN(data1)){
validate160.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2100},message:"must be <= 2100"}];
return false;
}
else {
if(data1 < 1900 || isNaN(data1)){
validate160.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1900},message:"must be >= 1900"}];
return false;
}
}
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tarih_bas !== undefined){
let data2 = data.tarih_bas;
const _errs6 = errors;
const _errs7 = errors;
if(errors === _errs7){
if(errors === _errs7){
if(typeof data2 === "string"){
if(!pattern7.test(data2)){
validate160.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data2))){
validate160.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate160.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid0 = _errs6 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tarih_bit !== undefined){
let data3 = data.tarih_bit;
const _errs9 = errors;
const _errs10 = errors;
if(errors === _errs10){
if(errors === _errs10){
if(typeof data3 === "string"){
if(!pattern7.test(data3)){
validate160.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data3))){
validate160.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate160.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid0 = _errs9 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayfa !== undefined){
let data4 = data.sayfa;
const _errs12 = errors;
if(!(((typeof data4 == "number") && (!(data4 % 1) && !isNaN(data4))) && (isFinite(data4)))){
validate160.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs12){
if((typeof data4 == "number") && (isFinite(data4))){
if(data4 > 200 || isNaN(data4)){
validate160.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 200},message:"must be <= 200"}];
return false;
}
else {
if(data4 < 1 || isNaN(data4)){
validate160.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs12 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
}
else {
validate160.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate160.errors = vErrors;
return errors === 0;
}
validate160.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const kvkk__getir = validate161;
const schema253 = {"description":"KVKK Kurul karar özeti metni gövdesi = adaptör `getir` parametreleri. Tam olarak biri verilmelidir (ikisi birden ya da hiçbiri: ayristirma/yol_ya_da_karar_no). yol karar sayfasının yolu ya da tam adresidir (`/Icerik/<sayfa_no>/<yıl>-<karar_no>`; yalnız https://www.kvkk.gov.tr). karar_no `YYYY/N` ya da `YYYY-N` biçimindedir; sayfa kimliği karar numarasından türetilemez, bu yüzden önce sitenin aramasıyla bulunur (ikinci istek). http_404/karar_bulunamadi YALNIZ arama tek sayfa, okunabilir ve hiçbir öğe atlanmadan döndüğünde ve hiçbiri eşleşmediğinde verilir; arama boşsa, bazı öğeler okunamadıysa ya da sonuç birden çok sayfaysa (yalnız ilk sayfaya bakılır) ayristirma_kaymasi/arama_sonucu_dogrulanamadi verir (yokluk kanıtlanamaz); liste kaymışsa ayristirma_kaymasi/liste_ogeleri_okunamadi; birden çok eşleşme ayristirma/karar_belirsiz. Sayfa bir Kurul karar numarası taşımalıdır (\"Karar No\" künye tablosu ya da \"<tarih> tarihli ve <yıl>/<no> sayılı\" başlığı; gövde metnindeki alıntı sayılmaz): taşımıyorsa karar sayılmaz (adreste/karar_no'da numara varsa ayristirma_kaymasi/kimlik_dogrulanamadi, yoksa ayristirma/karar_sayfasi_degil); numara istenenden farklıysa ayristirma/kimlik_uyusmazligi verir (başka kararın metni dönmez). Kararlar HTML'dir; yanıt PDF ise (içerik türü ya da %PDF- imzası) metin PDF'ten çıkarılır (mime application/pdf; künye tarih/konusu düşük güvenlidir ve belge ayristirma_kaymasi_olasi uyarısı taşır; şifreli/metinsiz/bozuk PDF pdf_donusturulemedi, 8 milyon karakteri aşan metin ayristirma/pdf_metni_cok_buyuk).","type":"object","additionalProperties":false,"properties":{"yol":{"type":"string","pattern":"^[\\s\\S]{1,300}(?![\\s\\S])"},"karar_no":{"type":"string","pattern":"^\\s*(?:19|20)[0-9]{2}\\s*[/-]\\s*[0-9]{1,6}\\s*(?![\\s\\S])"}},"oneOf":[{"required":["yol"]},{"required":["karar_no"]}]};
const pattern122 = new RegExp("^[\\s\\S]{1,300}(?![\\s\\S])", "u");
const pattern123 = new RegExp("^\\s*(?:19|20)[0-9]{2}\\s*[/-]\\s*[0-9]{1,6}\\s*(?![\\s\\S])", "u");

function validate161(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate161.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
let valid0 = false;
let passing0 = null;
const _errs2 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.yol === undefined) && (missing0 = "yol")){
const err0 = {instancePath,schemaPath:"#/oneOf/0/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
}
var _valid0 = _errs2 === errors;
if(_valid0){
valid0 = true;
passing0 = 0;
}
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if((data.karar_no === undefined) && (missing1 = "karar_no")){
const err1 = {instancePath,schemaPath:"#/oneOf/1/required",keyword:"required",params:{missingProperty: missing1},message:"must have required property '"+missing1+"'"};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
var _valid0 = _errs3 === errors;
if(_valid0 && valid0){
valid0 = false;
passing0 = [passing0, 1];
}
else {
if(_valid0){
valid0 = true;
passing0 = 1;
}
}
if(!valid0){
const err2 = {instancePath,schemaPath:"#/oneOf",keyword:"oneOf",params:{passingSchemas: passing0},message:"must match exactly one schema in oneOf"};
if(vErrors === null){
vErrors = [err2];
}
else {
vErrors.push(err2);
}
errors++;
validate161.errors = vErrors;
return false;
}
else {
errors = _errs1;
if(vErrors !== null){
if(_errs1){
vErrors.length = _errs1;
}
else {
vErrors = null;
}
}
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs4 = errors;
for(const key0 in data){
if(!((key0 === "yol") || (key0 === "karar_no"))){
validate161.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs4 === errors){
if(data.yol !== undefined){
let data0 = data.yol;
const _errs5 = errors;
if(errors === _errs5){
if(typeof data0 === "string"){
if(!pattern122.test(data0)){
validate161.errors = [{instancePath:instancePath+"/yol",schemaPath:"#/properties/yol/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,300}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,300}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate161.errors = [{instancePath:instancePath+"/yol",schemaPath:"#/properties/yol/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid1 = _errs5 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.karar_no !== undefined){
let data1 = data.karar_no;
const _errs7 = errors;
if(errors === _errs7){
if(typeof data1 === "string"){
if(!pattern123.test(data1)){
validate161.errors = [{instancePath:instancePath+"/karar_no",schemaPath:"#/properties/karar_no/pattern",keyword:"pattern",params:{pattern: "^\\s*(?:19|20)[0-9]{2}\\s*[/-]\\s*[0-9]{1,6}\\s*(?![\\s\\S])"},message:"must match pattern \""+"^\\s*(?:19|20)[0-9]{2}\\s*[/-]\\s*[0-9]{1,6}\\s*(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate161.errors = [{instancePath:instancePath+"/karar_no",schemaPath:"#/properties/karar_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid1 = _errs7 === errors;
}
else {
var valid1 = true;
}
}
}
}
else {
validate161.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate161.errors = vErrors;
return errors === 0;
}
validate161.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const liste_belge__ara = validate162;
const schema254 = {"description":"Ortak liste uyarlayıcısının listesi ve araması. metin, baslik, sayi: sitenin arama alanı, en çok biri; tarih_bas ve tarih_bit onlarla birlikte ya da tek başına verilebilir. Sitede karşılığı olmayan arama istek atılmadan ayristirma/aramasiz_kaynak olur. sayfa 1 tabanlıdır.","type":"object","additionalProperties":false,"properties":{"bolum":{"type":"string"},"yil":{"type":"integer","minimum":2000,"maximum":2100},"sayfa":{"type":"integer","minimum":1,"maximum":2000},"metin":{"type":"string","pattern":"^[\\s\\S]{1,200}(?![\\s\\S])"},"baslik":{"type":"string","pattern":"^[\\s\\S]{1,200}(?![\\s\\S])"},"sayi":{"type":"string","pattern":"^[\\s\\S]{1,200}(?![\\s\\S])"},"tarih_bas":{"$ref":"zarf.schema.json#/$defs/Tarih"},"tarih_bit":{"$ref":"zarf.schema.json#/$defs/Tarih"}},"allOf":[{"not":{"required":["metin","baslik"]}},{"not":{"required":["metin","sayi"]}},{"not":{"required":["baslik","sayi"]}}]};
const pattern124 = new RegExp("^[\\s\\S]{1,200}(?![\\s\\S])", "u");

function validate162(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate162.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
const _errs2 = errors;
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if(((data.metin === undefined) && (missing0 = "metin")) || ((data.baslik === undefined) && (missing0 = "baslik"))){
const err0 = {};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
}
var valid1 = _errs3 === errors;
if(valid1){
validate162.errors = [{instancePath,schemaPath:"#/allOf/0/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs2;
if(vErrors !== null){
if(_errs2){
vErrors.length = _errs2;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs1 === errors;
if(valid0){
const _errs4 = errors;
const _errs5 = errors;
const _errs6 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if(((data.metin === undefined) && (missing1 = "metin")) || ((data.sayi === undefined) && (missing1 = "sayi"))){
const err1 = {};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
var valid2 = _errs6 === errors;
if(valid2){
validate162.errors = [{instancePath,schemaPath:"#/allOf/1/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs5;
if(vErrors !== null){
if(_errs5){
vErrors.length = _errs5;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs4 === errors;
if(valid0){
const _errs7 = errors;
const _errs8 = errors;
const _errs9 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing2;
if(((data.baslik === undefined) && (missing2 = "baslik")) || ((data.sayi === undefined) && (missing2 = "sayi"))){
const err2 = {};
if(vErrors === null){
vErrors = [err2];
}
else {
vErrors.push(err2);
}
errors++;
}
}
var valid3 = _errs9 === errors;
if(valid3){
validate162.errors = [{instancePath,schemaPath:"#/allOf/2/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs8;
if(vErrors !== null){
if(_errs8){
vErrors.length = _errs8;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs7 === errors;
}
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs10 = errors;
for(const key0 in data){
if(!((((((((key0 === "bolum") || (key0 === "yil")) || (key0 === "sayfa")) || (key0 === "metin")) || (key0 === "baslik")) || (key0 === "sayi")) || (key0 === "tarih_bas")) || (key0 === "tarih_bit"))){
validate162.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs10 === errors){
if(data.bolum !== undefined){
const _errs11 = errors;
if(typeof data.bolum !== "string"){
validate162.errors = [{instancePath:instancePath+"/bolum",schemaPath:"#/properties/bolum/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
var valid4 = _errs11 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.yil !== undefined){
let data1 = data.yil;
const _errs13 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate162.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs13){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 2100 || isNaN(data1)){
validate162.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2100},message:"must be <= 2100"}];
return false;
}
else {
if(data1 < 2000 || isNaN(data1)){
validate162.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 2000},message:"must be >= 2000"}];
return false;
}
}
}
}
var valid4 = _errs13 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.sayfa !== undefined){
let data2 = data.sayfa;
const _errs15 = errors;
if(!(((typeof data2 == "number") && (!(data2 % 1) && !isNaN(data2))) && (isFinite(data2)))){
validate162.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs15){
if((typeof data2 == "number") && (isFinite(data2))){
if(data2 > 2000 || isNaN(data2)){
validate162.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2000},message:"must be <= 2000"}];
return false;
}
else {
if(data2 < 1 || isNaN(data2)){
validate162.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid4 = _errs15 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.metin !== undefined){
let data3 = data.metin;
const _errs17 = errors;
if(errors === _errs17){
if(typeof data3 === "string"){
if(!pattern124.test(data3)){
validate162.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,200}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,200}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate162.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid4 = _errs17 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.baslik !== undefined){
let data4 = data.baslik;
const _errs19 = errors;
if(errors === _errs19){
if(typeof data4 === "string"){
if(!pattern124.test(data4)){
validate162.errors = [{instancePath:instancePath+"/baslik",schemaPath:"#/properties/baslik/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,200}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,200}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate162.errors = [{instancePath:instancePath+"/baslik",schemaPath:"#/properties/baslik/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid4 = _errs19 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.sayi !== undefined){
let data5 = data.sayi;
const _errs21 = errors;
if(errors === _errs21){
if(typeof data5 === "string"){
if(!pattern124.test(data5)){
validate162.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,200}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,200}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate162.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid4 = _errs21 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.tarih_bas !== undefined){
let data6 = data.tarih_bas;
const _errs23 = errors;
const _errs24 = errors;
if(errors === _errs24){
if(errors === _errs24){
if(typeof data6 === "string"){
if(!pattern7.test(data6)){
validate162.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data6))){
validate162.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate162.errors = [{instancePath:instancePath+"/tarih_bas",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid4 = _errs23 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.tarih_bit !== undefined){
let data7 = data.tarih_bit;
const _errs26 = errors;
const _errs27 = errors;
if(errors === _errs27){
if(errors === _errs27){
if(typeof data7 === "string"){
if(!pattern7.test(data7)){
validate162.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data7))){
validate162.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate162.errors = [{instancePath:instancePath+"/tarih_bit",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid4 = _errs26 === errors;
}
else {
var valid4 = true;
}
}
}
}
}
}
}
}
}
}
else {
validate162.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate162.errors = vErrors;
return errors === 0;
}
validate162.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const liste_belge__getir = validate163;
const schema257 = {"description":"Ortak liste uyarlayıcısının belgesi. adres bir liste satırının bağlantısıdır: yüzde kodlanmış, yalnız yazdırılabilir ASCII, en çok 600 karakter. Uyarlayıcı adresi ayrıca manifestin baglanti kalıbıyla denetler.","type":"object","additionalProperties":false,"required":["adres"],"properties":{"adres":{"type":"string","pattern":"^https://[!-~]{1,592}(?![\\s\\S])"},"sayi":{"type":"string","pattern":"^[\\s\\S]{1,40}(?![\\s\\S])","description":"Listeden bilinen belge numarası (künyeye yazılır)."}}};
const pattern129 = new RegExp("^https://[!-~]{1,592}(?![\\s\\S])", "u");
const pattern130 = new RegExp("^[\\s\\S]{1,40}(?![\\s\\S])", "u");

function validate163(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate163.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.adres === undefined) && (missing0 = "adres")){
validate163.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "adres") || (key0 === "sayi"))){
validate163.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.adres !== undefined){
let data0 = data.adres;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern129.test(data0)){
validate163.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/pattern",keyword:"pattern",params:{pattern: "^https://[!-~]{1,592}(?![\\s\\S])"},message:"must match pattern \""+"^https://[!-~]{1,592}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate163.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayi !== undefined){
let data1 = data.sayi;
const _errs4 = errors;
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern130.test(data1)){
validate163.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,40}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,40}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate163.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
else {
validate163.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate163.errors = vErrors;
return errors === 0;
}
validate163.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const mevzuat_gov__ara = validate164;
const schema258 = {"description":"mevzuat.gov.tr arama gövdesi = adaptör `ara` parametreleri. ifade kırpıldıktan sonra 2–250 karakter olmalıdır (alt sınır şemada, üst sınır adaptörde: ayristirma/gecersiz_ifade); kaynağa Base64(UTF-8) olarak gider. tur 1–99 tamsayıdır (1 = Kanun; metin türü adı kabul edilmez). yer Baslik, Icerik ya da Tumu. sayfa 0 tabanlıdır (start = sayfa*boyut); boyut 100'ü aşarsa adaptör kırpar ve boyut_kirpildi uyarısı verir (reddetmez). Boyut ve sayfa kaynağın DataTables start/length alanlarına çevrilir; kesin gövde biçimi Task 3 Step 7'de canlı doğrulanır.","type":"object","additionalProperties":false,"required":["ifade","tur"],"properties":{"ifade":{"type":"string","pattern":"\\S[\\s\\S]*\\S"},"tur":{"type":"integer","minimum":1,"maximum":99},"yer":{"enum":["Baslik","Icerik","Tumu"]},"sayfa":{"type":"integer","minimum":0},"boyut":{"type":"integer","minimum":1}}};
const pattern131 = new RegExp("\\S[\\s\\S]*\\S", "u");

function validate164(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate164.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if(((data.ifade === undefined) && (missing0 = "ifade")) || ((data.tur === undefined) && (missing0 = "tur"))){
validate164.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(((((key0 === "ifade") || (key0 === "tur")) || (key0 === "yer")) || (key0 === "sayfa")) || (key0 === "boyut"))){
validate164.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.ifade !== undefined){
let data0 = data.ifade;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern131.test(data0)){
validate164.errors = [{instancePath:instancePath+"/ifade",schemaPath:"#/properties/ifade/pattern",keyword:"pattern",params:{pattern: "\\S[\\s\\S]*\\S"},message:"must match pattern \""+"\\S[\\s\\S]*\\S"+"\""}];
return false;
}
}
else {
validate164.errors = [{instancePath:instancePath+"/ifade",schemaPath:"#/properties/ifade/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tur !== undefined){
let data1 = data.tur;
const _errs4 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate164.errors = [{instancePath:instancePath+"/tur",schemaPath:"#/properties/tur/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs4){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 99 || isNaN(data1)){
validate164.errors = [{instancePath:instancePath+"/tur",schemaPath:"#/properties/tur/maximum",keyword:"maximum",params:{comparison: "<=", limit: 99},message:"must be <= 99"}];
return false;
}
else {
if(data1 < 1 || isNaN(data1)){
validate164.errors = [{instancePath:instancePath+"/tur",schemaPath:"#/properties/tur/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.yer !== undefined){
let data2 = data.yer;
const _errs6 = errors;
if(!(((data2 === "Baslik") || (data2 === "Icerik")) || (data2 === "Tumu"))){
validate164.errors = [{instancePath:instancePath+"/yer",schemaPath:"#/properties/yer/enum",keyword:"enum",params:{allowedValues: schema258.properties.yer.enum},message:"must be equal to one of the allowed values"}];
return false;
}
var valid0 = _errs6 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayfa !== undefined){
let data3 = data.sayfa;
const _errs7 = errors;
if(!(((typeof data3 == "number") && (!(data3 % 1) && !isNaN(data3))) && (isFinite(data3)))){
validate164.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs7){
if((typeof data3 == "number") && (isFinite(data3))){
if(data3 < 0 || isNaN(data3)){
validate164.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"}];
return false;
}
}
}
var valid0 = _errs7 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.boyut !== undefined){
let data4 = data.boyut;
const _errs9 = errors;
if(!(((typeof data4 == "number") && (!(data4 % 1) && !isNaN(data4))) && (isFinite(data4)))){
validate164.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs9){
if((typeof data4 == "number") && (isFinite(data4))){
if(data4 < 1 || isNaN(data4)){
validate164.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid0 = _errs9 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
}
}
else {
validate164.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate164.errors = vErrors;
return errors === 0;
}
validate164.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const mevzuat_gov__metin = validate165;
const schema259 = {"description":"mevzuat.gov.tr metin gövdesi = adaptör `metin` parametreleri (MevzuatFihristDetayIframe). tur, no ve tertip bir `ara` sonucundaki künye kimliğinden (`mevzuat_gov:<tur>.<tertip>.<no>`) gelir; tertip ASLA varsayılmaz. no en çok 9 haneli ASCII rakam dizisidir (baştaki sıfırlar atılır; yalnız sıfırlardan oluşan numarayı adaptör reddeder) ve satır sonu kabul edilmez. 9 hane ölçülen en uzun mevzuat numarasıdır (Bedesten'de yönetmelik 200915478; mevzuat.gov.tr bağlantılarında 8 haneli MevzuatNo=20112226) ve `kanun_no_normallestir` sınırıyla aynıdır; künyedeki `mevzuat_no` (ara sonucu) ise en çok 6 hanedir.","type":"object","additionalProperties":false,"required":["tur","no","tertip"],"properties":{"tur":{"type":"integer","minimum":1,"maximum":99},"no":{"type":"string","pattern":"^[0-9]{1,9}(?![\\s\\S])","allOf":[{"pattern":"[1-9]"}]},"tertip":{"type":"string","pattern":"^[0-9]{1,2}(?![\\s\\S])"}}};
const pattern132 = new RegExp("[1-9]", "u");
const pattern133 = new RegExp("^[0-9]{1,9}(?![\\s\\S])", "u");
const pattern134 = new RegExp("^[0-9]{1,2}(?![\\s\\S])", "u");

function validate165(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate165.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((((data.tur === undefined) && (missing0 = "tur")) || ((data.no === undefined) && (missing0 = "no"))) || ((data.tertip === undefined) && (missing0 = "tertip"))){
validate165.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(((key0 === "tur") || (key0 === "no")) || (key0 === "tertip"))){
validate165.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.tur !== undefined){
let data0 = data.tur;
const _errs2 = errors;
if(!(((typeof data0 == "number") && (!(data0 % 1) && !isNaN(data0))) && (isFinite(data0)))){
validate165.errors = [{instancePath:instancePath+"/tur",schemaPath:"#/properties/tur/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs2){
if((typeof data0 == "number") && (isFinite(data0))){
if(data0 > 99 || isNaN(data0)){
validate165.errors = [{instancePath:instancePath+"/tur",schemaPath:"#/properties/tur/maximum",keyword:"maximum",params:{comparison: "<=", limit: 99},message:"must be <= 99"}];
return false;
}
else {
if(data0 < 1 || isNaN(data0)){
validate165.errors = [{instancePath:instancePath+"/tur",schemaPath:"#/properties/tur/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.no !== undefined){
let data1 = data.no;
const _errs4 = errors;
if(typeof data1 === "string"){
if(!pattern132.test(data1)){
validate165.errors = [{instancePath:instancePath+"/no",schemaPath:"#/properties/no/allOf/0/pattern",keyword:"pattern",params:{pattern: "[1-9]"},message:"must match pattern \""+"[1-9]"+"\""}];
return false;
}
}
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern133.test(data1)){
validate165.errors = [{instancePath:instancePath+"/no",schemaPath:"#/properties/no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{1,9}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{1,9}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate165.errors = [{instancePath:instancePath+"/no",schemaPath:"#/properties/no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.tertip !== undefined){
let data2 = data.tertip;
const _errs7 = errors;
if(errors === _errs7){
if(typeof data2 === "string"){
if(!pattern134.test(data2)){
validate165.errors = [{instancePath:instancePath+"/tertip",schemaPath:"#/properties/tertip/pattern",keyword:"pattern",params:{pattern: "^[0-9]{1,2}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{1,2}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate165.errors = [{instancePath:instancePath+"/tertip",schemaPath:"#/properties/tertip/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs7 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
else {
validate165.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate165.errors = vErrors;
return errors === 0;
}
validate165.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const rekabet__ara = validate166;
const schema260 = {"description":"Rekabet Kurulu kararı arama: sorgu sitenin arama alanlarından birine gider (metin: karar metni, baslik: karar başlığı, sayi: karar numarası). En çok biri verilir; hiçbiri verilmezse sitenin listesi okunur. sayfa 1 tabanlıdır.","type":"object","additionalProperties":false,"properties":{"metin":{"type":"string","pattern":"^[\\s\\S]{1,200}(?![\\s\\S])"},"baslik":{"type":"string","pattern":"^[\\s\\S]{1,200}(?![\\s\\S])"},"sayi":{"type":"string","pattern":"^[\\s\\S]{1,200}(?![\\s\\S])"},"sayfa":{"type":"integer","minimum":1,"maximum":2000}},"allOf":[{"not":{"required":["metin","baslik"]}},{"not":{"required":["metin","sayi"]}},{"not":{"required":["baslik","sayi"]}}]};

function validate166(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate166.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
const _errs2 = errors;
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if(((data.metin === undefined) && (missing0 = "metin")) || ((data.baslik === undefined) && (missing0 = "baslik"))){
const err0 = {};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
}
var valid1 = _errs3 === errors;
if(valid1){
validate166.errors = [{instancePath,schemaPath:"#/allOf/0/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs2;
if(vErrors !== null){
if(_errs2){
vErrors.length = _errs2;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs1 === errors;
if(valid0){
const _errs4 = errors;
const _errs5 = errors;
const _errs6 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if(((data.metin === undefined) && (missing1 = "metin")) || ((data.sayi === undefined) && (missing1 = "sayi"))){
const err1 = {};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
var valid2 = _errs6 === errors;
if(valid2){
validate166.errors = [{instancePath,schemaPath:"#/allOf/1/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs5;
if(vErrors !== null){
if(_errs5){
vErrors.length = _errs5;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs4 === errors;
if(valid0){
const _errs7 = errors;
const _errs8 = errors;
const _errs9 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing2;
if(((data.baslik === undefined) && (missing2 = "baslik")) || ((data.sayi === undefined) && (missing2 = "sayi"))){
const err2 = {};
if(vErrors === null){
vErrors = [err2];
}
else {
vErrors.push(err2);
}
errors++;
}
}
var valid3 = _errs9 === errors;
if(valid3){
validate166.errors = [{instancePath,schemaPath:"#/allOf/2/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs8;
if(vErrors !== null){
if(_errs8){
vErrors.length = _errs8;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs7 === errors;
}
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs10 = errors;
for(const key0 in data){
if(!((((key0 === "metin") || (key0 === "baslik")) || (key0 === "sayi")) || (key0 === "sayfa"))){
validate166.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs10 === errors){
if(data.metin !== undefined){
let data0 = data.metin;
const _errs11 = errors;
if(errors === _errs11){
if(typeof data0 === "string"){
if(!pattern124.test(data0)){
validate166.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,200}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,200}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate166.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid4 = _errs11 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.baslik !== undefined){
let data1 = data.baslik;
const _errs13 = errors;
if(errors === _errs13){
if(typeof data1 === "string"){
if(!pattern124.test(data1)){
validate166.errors = [{instancePath:instancePath+"/baslik",schemaPath:"#/properties/baslik/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,200}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,200}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate166.errors = [{instancePath:instancePath+"/baslik",schemaPath:"#/properties/baslik/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid4 = _errs13 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.sayi !== undefined){
let data2 = data.sayi;
const _errs15 = errors;
if(errors === _errs15){
if(typeof data2 === "string"){
if(!pattern124.test(data2)){
validate166.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,200}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,200}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate166.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid4 = _errs15 === errors;
}
else {
var valid4 = true;
}
if(valid4){
if(data.sayfa !== undefined){
let data3 = data.sayfa;
const _errs17 = errors;
if(!(((typeof data3 == "number") && (!(data3 % 1) && !isNaN(data3))) && (isFinite(data3)))){
validate166.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs17){
if((typeof data3 == "number") && (isFinite(data3))){
if(data3 > 2000 || isNaN(data3)){
validate166.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2000},message:"must be <= 2000"}];
return false;
}
else {
if(data3 < 1 || isNaN(data3)){
validate166.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid4 = _errs17 === errors;
}
else {
var valid4 = true;
}
}
}
}
}
}
else {
validate166.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate166.errors = vErrors;
return errors === 0;
}
validate166.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const rekabet__getir = validate167;
const schema261 = {"description":"Rekabet Kurulu kararı. adres kararın sitedeki sayfasıdır; kararId bir liste satırından gelir, üretilmez.","type":"object","additionalProperties":false,"required":["adres"],"properties":{"adres":{"type":"string","pattern":"^https://www\\.rekabet\\.gov\\.tr/Karar\\?kararId=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}(?![\\s\\S])"},"sayi":{"type":"string","pattern":"^[\\s\\S]{1,40}(?![\\s\\S])","description":"Listeden bilinen belge numarası (künyeye yazılır)."}}};
const pattern138 = new RegExp("^https://www\\.rekabet\\.gov\\.tr/Karar\\?kararId=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}(?![\\s\\S])", "u");

function validate167(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate167.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.adres === undefined) && (missing0 = "adres")){
validate167.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "adres") || (key0 === "sayi"))){
validate167.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.adres !== undefined){
let data0 = data.adres;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern138.test(data0)){
validate167.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/pattern",keyword:"pattern",params:{pattern: "^https://www\\.rekabet\\.gov\\.tr/Karar\\?kararId=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}(?![\\s\\S])"},message:"must match pattern \""+"^https://www\\.rekabet\\.gov\\.tr/Karar\\?kararId=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate167.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayi !== undefined){
let data1 = data.sayi;
const _errs4 = errors;
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern130.test(data1)){
validate167.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,40}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,40}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate167.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
else {
validate167.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate167.errors = vErrors;
return errors === 0;
}
validate167.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const reklam__ara = validate168;
const schema262 = {"description":"Reklam Kurulu bülten listesi: site aramasızdır ve liste tek sayfadır, parametre yoktur. Numara, tarih ve konu süzmesi kapıdadır.","type":"object","additionalProperties":false,"properties":{}};

function validate168(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate168.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
for(const key0 in data){
validate168.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
else {
validate168.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate168.errors = vErrors;
return errors === 0;
}
validate168.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const reklam__getir = validate169;
const schema263 = {"description":"Reklam Kurulu bülteni. adres bir liste satırının belge bağlantısıdır: yüzde kodlanmış, yalnız yazdırılabilir ASCII, en çok 600 karakter. Yolda nokta parçası (`/../`, kodlanmışı da) ve ters bölü reddedilir: adres /data/ dışına çıkardı; dosya adının içindeki `..` geçer (gerçek bültenlerde var). Uzunluk sınırları desenle yazılır: maxLength, üretilen doğrulayıcıyı Ajv çalışma zamanına bağlardı.","type":"object","additionalProperties":false,"required":["adres"],"properties":{"adres":{"type":"string","pattern":"^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://ticaret\\.gov\\.tr/data/[!-~]+(?![\\s\\S])"},"sayi":{"type":"string","pattern":"^[\\s\\S]{1,40}(?![\\s\\S])","description":"Listeden bilinen belge numarası (künyeye yazılır)."}}};
const pattern140 = new RegExp("^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://ticaret\\.gov\\.tr/data/[!-~]+(?![\\s\\S])", "u");

function validate169(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate169.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.adres === undefined) && (missing0 = "adres")){
validate169.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "adres") || (key0 === "sayi"))){
validate169.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.adres !== undefined){
let data0 = data.adres;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern140.test(data0)){
validate169.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/pattern",keyword:"pattern",params:{pattern: "^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://ticaret\\.gov\\.tr/data/[!-~]+(?![\\s\\S])"},message:"must match pattern \""+"^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://ticaret\\.gov\\.tr/data/[!-~]+(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate169.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayi !== undefined){
let data1 = data.sayi;
const _errs4 = errors;
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern130.test(data1)){
validate169.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,40}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,40}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate169.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
else {
validate169.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate169.errors = vErrors;
return errors === 0;
}
validate169.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const resmi_gazete__fihrist = validate170;
const schema264 = {"description":"Resmî Gazete fihrist gövdesi = adaptör `fihrist` parametreleri. gun YYYY-AA-GG metnidir (satır sonu kabul edilmez). Bugünden (İstanbul) sonraki ve 1920-01-01'den önceki günleri adaptör kaynağa gitmeden reddeder (ayristirma/gecersiz_tarih). Çağrı başına tam olarak bir istek atılır: `/eskiler/YYYY/AA/YYYYAAGG.htm`. mukerrer verilmezse ve gün sayfası aynı güne ait mükerrer sayı fihristlerine (YYYYAAGGM<n>.htm) bağlanıyorsa o sayfalar istenmez; sonuca `mukerrer_sayi_var:<n>` uyarısı eklenir. mukerrer=n (1–999999 tamsayı; bool, metin, 0 ve negatif reddedilir: ayristirma/gecersiz_mukerrer) verilirse `/eskiler/YYYY/AA/YYYYAAGGM<n>.htm` istenir ve yalnız mükerrer numarası n olan kalemler döner. Bir sayfadan en çok 2000 eşleşen bağlantı işlenir (aşılırsa sonuc_tavani_kesildi); en çok 20 farklı mükerrer sayı uyarı olur (fazlası için de sonuc_tavani_kesildi). Gün sayfasında kalem yok ama mükerrer fihristi bağlantısı varsa sonuç boş dönmez: ayristirma/yalniz_mukerrer_fihristi:<n1,n2,…> (sayılar artan, en çok 20). Günün dizininde, adı günün sekiz hanesiyle başlayan ama YYYYAAGG[M<n>][-<N>].(htm|pdf) biçimine uymayan bağlantı varsa ayristirma_kaymasi_olasi ve okunamayan_satir (farklı dosya sayısı) yazılır.","type":"object","additionalProperties":false,"required":["gun"],"properties":{"gun":{"$ref":"zarf.schema.json#/$defs/Tarih","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}(?![\\s\\S])"},"mukerrer":{"type":"integer","minimum":1,"maximum":999999}}};
const pattern143 = new RegExp("^[0-9]{4}-[0-9]{2}-[0-9]{2}(?![\\s\\S])", "u");

function validate170(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate170.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.gun === undefined) && (missing0 = "gun")){
validate170.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "gun") || (key0 === "mukerrer"))){
validate170.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.gun !== undefined){
let data0 = data.gun;
const _errs2 = errors;
const _errs3 = errors;
if(errors === _errs3){
if(errors === _errs3){
if(typeof data0 === "string"){
if(!pattern7.test(data0)){
validate170.errors = [{instancePath:instancePath+"/gun",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data0))){
validate170.errors = [{instancePath:instancePath+"/gun",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate170.errors = [{instancePath:instancePath+"/gun",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern143.test(data0)){
validate170.errors = [{instancePath:instancePath+"/gun",schemaPath:"#/properties/gun/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{4}-[0-9]{2}-[0-9]{2}(?![\\s\\S])"+"\""}];
return false;
}
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.mukerrer !== undefined){
let data1 = data.mukerrer;
const _errs5 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate170.errors = [{instancePath:instancePath+"/mukerrer",schemaPath:"#/properties/mukerrer/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs5){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 999999 || isNaN(data1)){
validate170.errors = [{instancePath:instancePath+"/mukerrer",schemaPath:"#/properties/mukerrer/maximum",keyword:"maximum",params:{comparison: "<=", limit: 999999},message:"must be <= 999999"}];
return false;
}
else {
if(data1 < 1 || isNaN(data1)){
validate170.errors = [{instancePath:instancePath+"/mukerrer",schemaPath:"#/properties/mukerrer/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs5 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
else {
validate170.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate170.errors = vErrors;
return errors === 0;
}
validate170.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const resmi_gazete__kalem_getir = validate171;
const schema266 = {"description":"Resmî Gazete kalem metni gövdesi = adaptör `kalem_getir` parametreleri. url bir fihrist sonucundaki RGKalemi.url'dir; yalnız https://www.resmigazete.gov.tr/eskiler/YYYY/AA/YYYYAAGG[M<n>][-<N>[-<ek>]].(htm|pdf) biçimi kabul edilir (M harfi ve uzantı harf boyu ayırmaz; sorgu, parça, kullanıcı bilgisi, bağlantı noktası, `..` ve yüzde kodlaması yok; satır sonu kabul edilmez). Dizin yılı/ayı dosya gününe uymalı, gün takvimde var olmalı ve 1920-01-01 ile bugün (İstanbul) arasında olmalıdır: bunları adaptör kaynağa gitmeden denetler (ayristirma/gecersiz_url).","type":"object","additionalProperties":false,"required":["url"],"properties":{"url":{"type":"string","pattern":"^https://www\\.resmigazete\\.gov\\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:[Mm][0-9]{1,6})?(?:-[0-9]{1,6}(?:-[0-9]{1,3})?)?\\.(?:[Hh][Tt][Mm]|[Pp][Dd][Ff])(?![\\s\\S])"}}};
const pattern144 = new RegExp("^https://www\\.resmigazete\\.gov\\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:[Mm][0-9]{1,6})?(?:-[0-9]{1,6}(?:-[0-9]{1,3})?)?\\.(?:[Hh][Tt][Mm]|[Pp][Dd][Ff])(?![\\s\\S])", "u");

function validate171(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate171.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.url === undefined) && (missing0 = "url")){
validate171.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "url")){
validate171.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.url !== undefined){
let data0 = data.url;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern144.test(data0)){
validate171.errors = [{instancePath:instancePath+"/url",schemaPath:"#/properties/url/pattern",keyword:"pattern",params:{pattern: "^https://www\\.resmigazete\\.gov\\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:[Mm][0-9]{1,6})?(?:-[0-9]{1,6}(?:-[0-9]{1,3})?)?\\.(?:[Hh][Tt][Mm]|[Pp][Dd][Ff])(?![\\s\\S])"},message:"must match pattern \""+"^https://www\\.resmigazete\\.gov\\.tr/eskiler/([0-9]{4})/([0-9]{2})/([0-9]{8})(?:[Mm][0-9]{1,6})?(?:-[0-9]{1,6}(?:-[0-9]{1,3})?)?\\.(?:[Hh][Tt][Mm]|[Pp][Dd][Ff])(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate171.errors = [{instancePath:instancePath+"/url",schemaPath:"#/properties/url/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate171.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate171.errors = vErrors;
return errors === 0;
}
validate171.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const resmi_veri__ara = validate172;
const schema267 = {"description":"Resmî veri kaynağının listesi ya da araması; sayfa 1 tabanlıdır. kimlik tek başına verilir: tek öge. Kimliği uyarlayıcı ayrıca manifestin veri.kimlik kalıbıyla denetler; kaynağın yapamadığı arama istek atılmadan ayristirma/aramasiz_kaynak olur.","type":"object","additionalProperties":false,"properties":{"metin":{"type":"string","pattern":"^[\\s\\S]{1,250}(?![\\s\\S])"},"sayfa":{"type":"integer","minimum":1,"maximum":2000},"kimlik":{"type":"string","pattern":"^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])"}},"allOf":[{"not":{"required":["metin","kimlik"]}},{"not":{"required":["sayfa","kimlik"]}}]};
const pattern146 = new RegExp("^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])", "u");

function validate172(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate172.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
const _errs2 = errors;
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if(((data.metin === undefined) && (missing0 = "metin")) || ((data.kimlik === undefined) && (missing0 = "kimlik"))){
const err0 = {};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
}
var valid1 = _errs3 === errors;
if(valid1){
validate172.errors = [{instancePath,schemaPath:"#/allOf/0/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs2;
if(vErrors !== null){
if(_errs2){
vErrors.length = _errs2;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs1 === errors;
if(valid0){
const _errs4 = errors;
const _errs5 = errors;
const _errs6 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if(((data.sayfa === undefined) && (missing1 = "sayfa")) || ((data.kimlik === undefined) && (missing1 = "kimlik"))){
const err1 = {};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
var valid2 = _errs6 === errors;
if(valid2){
validate172.errors = [{instancePath,schemaPath:"#/allOf/1/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs5;
if(vErrors !== null){
if(_errs5){
vErrors.length = _errs5;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs4 === errors;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs7 = errors;
for(const key0 in data){
if(!(((key0 === "metin") || (key0 === "sayfa")) || (key0 === "kimlik"))){
validate172.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs7 === errors){
if(data.metin !== undefined){
let data0 = data.metin;
const _errs8 = errors;
if(errors === _errs8){
if(typeof data0 === "string"){
if(!pattern115.test(data0)){
validate172.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,250}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,250}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate172.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid3 = _errs8 === errors;
}
else {
var valid3 = true;
}
if(valid3){
if(data.sayfa !== undefined){
let data1 = data.sayfa;
const _errs10 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate172.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs10){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 2000 || isNaN(data1)){
validate172.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2000},message:"must be <= 2000"}];
return false;
}
else {
if(data1 < 1 || isNaN(data1)){
validate172.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid3 = _errs10 === errors;
}
else {
var valid3 = true;
}
if(valid3){
if(data.kimlik !== undefined){
let data2 = data.kimlik;
const _errs12 = errors;
if(errors === _errs12){
if(typeof data2 === "string"){
if(!pattern146.test(data2)){
validate172.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/pattern",keyword:"pattern",params:{pattern: "^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])"},message:"must match pattern \""+"^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate172.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid3 = _errs12 === errors;
}
else {
var valid3 = true;
}
}
}
}
}
else {
validate172.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate172.errors = vErrors;
return errors === 0;
}
validate172.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const resmi_veri__getir = validate173;
const schema268 = {"description":"Resmî veri belgesi. adres yalnız liste okunan kaynakta verilir: bir liste satırının bağlantısıdır (yüzde kodlanmış, yazdırılabilir ASCII, en çok 600 karakter); uyarlayıcı onu ayrıca manifestin baglanti kalıbıyla denetler. ilk_metin yalnız cellar'da: birleştirilmiş sürüm yerine ilk yayımlanan metin (giriş gerekçeleri yalnız ondadır).","type":"object","additionalProperties":false,"required":["kimlik"],"properties":{"kimlik":{"type":"string","pattern":"^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])"},"ilk_metin":{"type":"boolean"},"adres":{"type":"string","pattern":"^https://[!-~]{1,592}(?![\\s\\S])"}}};

function validate173(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate173.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.kimlik === undefined) && (missing0 = "kimlik")){
validate173.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(((key0 === "kimlik") || (key0 === "ilk_metin")) || (key0 === "adres"))){
validate173.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.kimlik !== undefined){
let data0 = data.kimlik;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern146.test(data0)){
validate173.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/pattern",keyword:"pattern",params:{pattern: "^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])"},message:"must match pattern \""+"^[a-z][a-z0-9_]*:[!-~]{1,100}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate173.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.ilk_metin !== undefined){
const _errs4 = errors;
if(typeof data.ilk_metin !== "boolean"){
validate173.errors = [{instancePath:instancePath+"/ilk_metin",schemaPath:"#/properties/ilk_metin/type",keyword:"type",params:{type: "boolean"},message:"must be boolean"}];
return false;
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.adres !== undefined){
let data2 = data.adres;
const _errs6 = errors;
if(errors === _errs6){
if(typeof data2 === "string"){
if(!pattern129.test(data2)){
validate173.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/pattern",keyword:"pattern",params:{pattern: "^https://[!-~]{1,592}(?![\\s\\S])"},message:"must match pattern \""+"^https://[!-~]{1,592}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate173.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs6 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
else {
validate173.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate173.errors = vErrors;
return errors === 0;
}
validate173.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const spk__ara = validate174;
const schema269 = {"description":"SPK bülten listesi: site aramasızdır, her yılın kendi sayfası vardır. yil verilmezse yılı adaptör seçer; sayfa 1 tabanlıdır.","type":"object","additionalProperties":false,"properties":{"yil":{"type":"integer","minimum":2000,"maximum":2100},"sayfa":{"type":"integer","minimum":1,"maximum":50}}};

function validate174(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate174.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "yil") || (key0 === "sayfa"))){
validate174.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.yil !== undefined){
let data0 = data.yil;
const _errs2 = errors;
if(!(((typeof data0 == "number") && (!(data0 % 1) && !isNaN(data0))) && (isFinite(data0)))){
validate174.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs2){
if((typeof data0 == "number") && (isFinite(data0))){
if(data0 > 2100 || isNaN(data0)){
validate174.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2100},message:"must be <= 2100"}];
return false;
}
else {
if(data0 < 2000 || isNaN(data0)){
validate174.errors = [{instancePath:instancePath+"/yil",schemaPath:"#/properties/yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 2000},message:"must be >= 2000"}];
return false;
}
}
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayfa !== undefined){
let data1 = data.sayfa;
const _errs4 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate174.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs4){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 50 || isNaN(data1)){
validate174.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 50},message:"must be <= 50"}];
return false;
}
else {
if(data1 < 1 || isNaN(data1)){
validate174.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
}
}
}
else {
validate174.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate174.errors = vErrors;
return errors === 0;
}
validate174.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const spk__getir = validate175;
const schema270 = {"description":"SPK bülteni. adres bir liste satırının belge bağlantısıdır (bkz. reklam.getir). Yaptırım verisini sunan ws.spk.gov.tr adresi kabul edilmez.","type":"object","additionalProperties":false,"required":["adres"],"properties":{"adres":{"type":"string","pattern":"^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://spk\\.gov\\.tr/data/[!-~]+(?![\\s\\S])"},"sayi":{"type":"string","pattern":"^[\\s\\S]{1,40}(?![\\s\\S])","description":"Listeden bilinen belge numarası (künyeye yazılır)."}}};
const pattern149 = new RegExp("^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://spk\\.gov\\.tr/data/[!-~]+(?![\\s\\S])", "u");

function validate175(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate175.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.adres === undefined) && (missing0 = "adres")){
validate175.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!((key0 === "adres") || (key0 === "sayi"))){
validate175.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.adres !== undefined){
let data0 = data.adres;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern149.test(data0)){
validate175.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/pattern",keyword:"pattern",params:{pattern: "^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://spk\\.gov\\.tr/data/[!-~]+(?![\\s\\S])"},message:"must match pattern \""+"^(?=[!-~]{1,600}(?![\\s\\S]))(?![!-~]*(?:\\\\|(?:/|%2[fF]|%5[cC])(?:\\.|%2[eE]){1,2}(?:[/?#]|%2[fF]|%5[cC]|(?![\\s\\S]))))https://spk\\.gov\\.tr/data/[!-~]+(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate175.errors = [{instancePath:instancePath+"/adres",schemaPath:"#/properties/adres/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.sayi !== undefined){
let data1 = data.sayi;
const _errs4 = errors;
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern130.test(data1)){
validate175.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,40}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,40}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate175.errors = [{instancePath:instancePath+"/sayi",schemaPath:"#/properties/sayi/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
else {
validate175.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate175.errors = vErrors;
return errors === 0;
}
validate175.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const untc__ara = validate176;
const schema271 = {"description":"resmi_veri gövdesinin aynısı; yalnız kimliğin sonundaki devlet adı boşluk, kesme ve Latin harfi taşıyabilir (untc:IV-4:Côte d'Ivoire). Denetim karakteri, yön işareti, < ve > geçmez.","type":"object","additionalProperties":false,"properties":{"metin":{"type":"string","pattern":"^[\\s\\S]{1,250}(?![\\s\\S])"},"sayfa":{"type":"integer","minimum":1,"maximum":2000},"kimlik":{"type":"string","pattern":"^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])"}},"allOf":[{"not":{"required":["metin","kimlik"]}},{"not":{"required":["sayfa","kimlik"]}}]};
const pattern152 = new RegExp("^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])", "u");

function validate176(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate176.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
const _errs2 = errors;
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if(((data.metin === undefined) && (missing0 = "metin")) || ((data.kimlik === undefined) && (missing0 = "kimlik"))){
const err0 = {};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
}
var valid1 = _errs3 === errors;
if(valid1){
validate176.errors = [{instancePath,schemaPath:"#/allOf/0/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs2;
if(vErrors !== null){
if(_errs2){
vErrors.length = _errs2;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs1 === errors;
if(valid0){
const _errs4 = errors;
const _errs5 = errors;
const _errs6 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if(((data.sayfa === undefined) && (missing1 = "sayfa")) || ((data.kimlik === undefined) && (missing1 = "kimlik"))){
const err1 = {};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
var valid2 = _errs6 === errors;
if(valid2){
validate176.errors = [{instancePath,schemaPath:"#/allOf/1/not",keyword:"not",params:{},message:"must NOT be valid"}];
return false;
}
else {
errors = _errs5;
if(vErrors !== null){
if(_errs5){
vErrors.length = _errs5;
}
else {
vErrors = null;
}
}
}
var valid0 = _errs4 === errors;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs7 = errors;
for(const key0 in data){
if(!(((key0 === "metin") || (key0 === "sayfa")) || (key0 === "kimlik"))){
validate176.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs7 === errors){
if(data.metin !== undefined){
let data0 = data.metin;
const _errs8 = errors;
if(errors === _errs8){
if(typeof data0 === "string"){
if(!pattern115.test(data0)){
validate176.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,250}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,250}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate176.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid3 = _errs8 === errors;
}
else {
var valid3 = true;
}
if(valid3){
if(data.sayfa !== undefined){
let data1 = data.sayfa;
const _errs10 = errors;
if(!(((typeof data1 == "number") && (!(data1 % 1) && !isNaN(data1))) && (isFinite(data1)))){
validate176.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs10){
if((typeof data1 == "number") && (isFinite(data1))){
if(data1 > 2000 || isNaN(data1)){
validate176.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/maximum",keyword:"maximum",params:{comparison: "<=", limit: 2000},message:"must be <= 2000"}];
return false;
}
else {
if(data1 < 1 || isNaN(data1)){
validate176.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
}
var valid3 = _errs10 === errors;
}
else {
var valid3 = true;
}
if(valid3){
if(data.kimlik !== undefined){
let data2 = data.kimlik;
const _errs12 = errors;
if(errors === _errs12){
if(typeof data2 === "string"){
if(!pattern152.test(data2)){
validate176.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/pattern",keyword:"pattern",params:{pattern: "^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])"},message:"must match pattern \""+"^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate176.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid3 = _errs12 === errors;
}
else {
var valid3 = true;
}
}
}
}
}
else {
validate176.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate176.errors = vErrors;
return errors === 0;
}
validate176.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const untc__getir = validate177;
const schema272 = {"description":"Devletin satırı; kimlik ara'daki gibidir.","type":"object","additionalProperties":false,"required":["kimlik"],"properties":{"kimlik":{"type":"string","pattern":"^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])"}}};

function validate177(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate177.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.kimlik === undefined) && (missing0 = "kimlik")){
validate177.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "kimlik")){
validate177.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.kimlik !== undefined){
let data0 = data.kimlik;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern152.test(data0)){
validate177.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/pattern",keyword:"pattern",params:{pattern: "^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])"},message:"must match pattern \""+"^untc:[!-9A-Z_a-z-]{1,20}(:[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ\\u0300-\\u036f ,.'’()-]{1,78})?(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate177.errors = [{instancePath:instancePath+"/kimlik",schemaPath:"#/properties/kimlik/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate177.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate177.errors = vErrors;
return errors === 0;
}
validate177.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const uyusmazlik__ara = validate178;
const schema273 = {"description":"Uyuşmazlık Mahkemesi listesi ve araması: en çok bir alan; hiçbiri verilmezse sitenin listesi okunur. esas_no ve karar_no YYYY/N.","type":"object","additionalProperties":false,"maxProperties":1,"properties":{"metin":{"type":"string","pattern":"^[\\s\\S]{1,255}(?![\\s\\S])"},"esas_no":{"type":"string","pattern":"^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"},"karar_no":{"type":"string","pattern":"^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"}}};
const pattern154 = new RegExp("^[\\s\\S]{1,255}(?![\\s\\S])", "u");
const pattern155 = new RegExp("^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])", "u");

function validate178(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate178.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
if(Object.keys(data).length > 1){
validate178.errors = [{instancePath,schemaPath:"#/maxProperties",keyword:"maxProperties",params:{limit: 1},message:"must NOT have more than 1 properties"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(((key0 === "metin") || (key0 === "esas_no")) || (key0 === "karar_no"))){
validate178.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.metin !== undefined){
let data0 = data.metin;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern154.test(data0)){
validate178.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/pattern",keyword:"pattern",params:{pattern: "^[\\s\\S]{1,255}(?![\\s\\S])"},message:"must match pattern \""+"^[\\s\\S]{1,255}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate178.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs2 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.esas_no !== undefined){
let data1 = data.esas_no;
const _errs4 = errors;
if(errors === _errs4){
if(typeof data1 === "string"){
if(!pattern155.test(data1)){
validate178.errors = [{instancePath:instancePath+"/esas_no",schemaPath:"#/properties/esas_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate178.errors = [{instancePath:instancePath+"/esas_no",schemaPath:"#/properties/esas_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs4 === errors;
}
else {
var valid0 = true;
}
if(valid0){
if(data.karar_no !== undefined){
let data2 = data.karar_no;
const _errs6 = errors;
if(errors === _errs6){
if(typeof data2 === "string"){
if(!pattern155.test(data2)){
validate178.errors = [{instancePath:instancePath+"/karar_no",schemaPath:"#/properties/karar_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate178.errors = [{instancePath:instancePath+"/karar_no",schemaPath:"#/properties/karar_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid0 = _errs6 === errors;
}
else {
var valid0 = true;
}
}
}
}
}
}
else {
validate178.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate178.errors = vErrors;
return errors === 0;
}
validate178.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const uyusmazlik__getir = validate179;
const schema274 = {"description":"Uyuşmazlık Mahkemesi kararı, esas numarasıyla (YYYY/N): belgenin adresi ondan kurulur.","type":"object","additionalProperties":false,"required":["esas_no"],"properties":{"esas_no":{"type":"string","pattern":"^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"}}};

function validate179(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate179.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.esas_no === undefined) && (missing0 = "esas_no")){
validate179.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "esas_no")){
validate179.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.esas_no !== undefined){
let data0 = data.esas_no;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern155.test(data0)){
validate179.errors = [{instancePath:instancePath+"/esas_no",schemaPath:"#/properties/esas_no/pattern",keyword:"pattern",params:{pattern: "^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"},message:"must match pattern \""+"^[0-9]{4}/[0-9]{1,6}(?![\\s\\S])"+"\""}];
return false;
}
}
else {
validate179.errors = [{instancePath:instancePath+"/esas_no",schemaPath:"#/properties/esas_no/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate179.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate179.errors = vErrors;
return errors === 0;
}
validate179.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const yargitay__ara = validate180;
const schema275 = {"description":"Yargıtay karar arama gövdesi = adaptör `ara` parametreleri. `metin` ya da `esas_yil` + `esas_sira` verilmelidir (yoksa adaptör ayristirma/sorgu_eksik verir). metin kırpılır; 3–250 karakter, ≤ 30 kelime ve `*` içermemelidir (adaptör denetler: ayristirma/sorgu_sinir_disi). Esas/karar parametreleri kaynağa gitmez: searchText `<esas_yil>/<esas_sira>` olur ve sonuç istemci tarafında süzülür (istemci_tarafi_suzme uyarısı; toplam süzme sonrası sayfa sayısıdır). Ad listeleri sözlükle uuid'ye çevrilir (bilinmeyen_ad / belirsiz_ad). Tarihler YYYY-AA-GG; biri verilirse adaptör diğer ucu tamamlar. sayfa 0 tabanlıdır; boyut 100'ü aşarsa adaptör kırpar ve boyut_kirpildi verir (reddetmez); (sayfa+1)*boyut > 1000 ise kaynağa istek atılmaz ve sonuc_tavani_kesildi verilir.","type":"object","additionalProperties":false,"anyOf":[{"required":["metin"]},{"required":["esas_yil","esas_sira"]}],"properties":{"metin":{"type":"string"},"mahkeme_turu_adlari":{"type":"array","minItems":1,"maxItems":50,"items":{"type":"string","pattern":"\\S"},"description":"Yargıtay mahkeme türü başlıkları (sozluk `mahkeme-turleri`). Büyük/küçük harf ve boşluk yok sayılır; önce tam başlık eşleşir. Önek taşımayan ad, tam başlık yoksa \"(Kapatılan)\" öneki atılarak da eşleşir; önekli ad yalnız tam başlığa eşleşir (yoksa bilinmeyen_ad)."},"daire_adlari":{"type":"array","minItems":1,"maxItems":50,"items":{"type":"string","pattern":"\\S"},"description":"Yargıtay daire başlıkları (sozluk `daireler`). Büyük/küçük harf ve boşluk yok sayılır; önce tam başlık eşleşir (etkin \"9. Hukuk Dairesi\", kapalı \"(Kapatılan) 9. Hukuk Dairesi\"). Önek taşımayan ad, tam başlık yoksa \"(Kapatılan)\" öneki atılarak da eşleşir; önekli ad yalnız tam başlığa eşleşir (yoksa bilinmeyen_ad, etkine düşmez). Kazanan basamakta birden çok uuid varsa belirsiz_ad."},"tarih_min":{"$ref":"zarf.schema.json#/$defs/Tarih"},"tarih_max":{"$ref":"zarf.schema.json#/$defs/Tarih"},"esas_yil":{"type":"integer","minimum":1},"esas_sira":{"type":"integer","minimum":1},"karar_yil":{"type":"integer","minimum":1},"karar_sira":{"type":"integer","minimum":1},"sayfa":{"type":"integer","minimum":0},"boyut":{"type":"integer","minimum":1}}};

function validate180(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate180.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
const _errs1 = errors;
let valid0 = false;
const _errs2 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.metin === undefined) && (missing0 = "metin")){
const err0 = {instancePath,schemaPath:"#/anyOf/0/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"};
if(vErrors === null){
vErrors = [err0];
}
else {
vErrors.push(err0);
}
errors++;
}
}
var _valid0 = _errs2 === errors;
valid0 = valid0 || _valid0;
const _errs3 = errors;
if(data && typeof data == "object" && !Array.isArray(data)){
let missing1;
if(((data.esas_yil === undefined) && (missing1 = "esas_yil")) || ((data.esas_sira === undefined) && (missing1 = "esas_sira"))){
const err1 = {instancePath,schemaPath:"#/anyOf/1/required",keyword:"required",params:{missingProperty: missing1},message:"must have required property '"+missing1+"'"};
if(vErrors === null){
vErrors = [err1];
}
else {
vErrors.push(err1);
}
errors++;
}
}
var _valid0 = _errs3 === errors;
valid0 = valid0 || _valid0;
if(!valid0){
const err2 = {instancePath,schemaPath:"#/anyOf",keyword:"anyOf",params:{},message:"must match a schema in anyOf"};
if(vErrors === null){
vErrors = [err2];
}
else {
vErrors.push(err2);
}
errors++;
validate180.errors = vErrors;
return false;
}
else {
errors = _errs1;
if(vErrors !== null){
if(_errs1){
vErrors.length = _errs1;
}
else {
vErrors = null;
}
}
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
const _errs4 = errors;
for(const key0 in data){
if(!(func1.call(schema275.properties, key0))){
validate180.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs4 === errors){
if(data.metin !== undefined){
const _errs5 = errors;
if(typeof data.metin !== "string"){
validate180.errors = [{instancePath:instancePath+"/metin",schemaPath:"#/properties/metin/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
var valid1 = _errs5 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.mahkeme_turu_adlari !== undefined){
let data1 = data.mahkeme_turu_adlari;
const _errs7 = errors;
if(errors === _errs7){
if(Array.isArray(data1)){
if(data1.length > 50){
validate180.errors = [{instancePath:instancePath+"/mahkeme_turu_adlari",schemaPath:"#/properties/mahkeme_turu_adlari/maxItems",keyword:"maxItems",params:{limit: 50},message:"must NOT have more than 50 items"}];
return false;
}
else {
if(data1.length < 1){
validate180.errors = [{instancePath:instancePath+"/mahkeme_turu_adlari",schemaPath:"#/properties/mahkeme_turu_adlari/minItems",keyword:"minItems",params:{limit: 1},message:"must NOT have fewer than 1 items"}];
return false;
}
else {
var valid2 = true;
const len0 = data1.length;
for(let i0=0; i0<len0; i0++){
let data2 = data1[i0];
const _errs9 = errors;
if(errors === _errs9){
if(typeof data2 === "string"){
if(!pattern8.test(data2)){
validate180.errors = [{instancePath:instancePath+"/mahkeme_turu_adlari/" + i0,schemaPath:"#/properties/mahkeme_turu_adlari/items/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""}];
return false;
}
}
else {
validate180.errors = [{instancePath:instancePath+"/mahkeme_turu_adlari/" + i0,schemaPath:"#/properties/mahkeme_turu_adlari/items/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid2 = _errs9 === errors;
if(!valid2){
break;
}
}
}
}
}
else {
validate180.errors = [{instancePath:instancePath+"/mahkeme_turu_adlari",schemaPath:"#/properties/mahkeme_turu_adlari/type",keyword:"type",params:{type: "array"},message:"must be array"}];
return false;
}
}
var valid1 = _errs7 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.daire_adlari !== undefined){
let data3 = data.daire_adlari;
const _errs11 = errors;
if(errors === _errs11){
if(Array.isArray(data3)){
if(data3.length > 50){
validate180.errors = [{instancePath:instancePath+"/daire_adlari",schemaPath:"#/properties/daire_adlari/maxItems",keyword:"maxItems",params:{limit: 50},message:"must NOT have more than 50 items"}];
return false;
}
else {
if(data3.length < 1){
validate180.errors = [{instancePath:instancePath+"/daire_adlari",schemaPath:"#/properties/daire_adlari/minItems",keyword:"minItems",params:{limit: 1},message:"must NOT have fewer than 1 items"}];
return false;
}
else {
var valid3 = true;
const len1 = data3.length;
for(let i1=0; i1<len1; i1++){
let data4 = data3[i1];
const _errs13 = errors;
if(errors === _errs13){
if(typeof data4 === "string"){
if(!pattern8.test(data4)){
validate180.errors = [{instancePath:instancePath+"/daire_adlari/" + i1,schemaPath:"#/properties/daire_adlari/items/pattern",keyword:"pattern",params:{pattern: "\\S"},message:"must match pattern \""+"\\S"+"\""}];
return false;
}
}
else {
validate180.errors = [{instancePath:instancePath+"/daire_adlari/" + i1,schemaPath:"#/properties/daire_adlari/items/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
var valid3 = _errs13 === errors;
if(!valid3){
break;
}
}
}
}
}
else {
validate180.errors = [{instancePath:instancePath+"/daire_adlari",schemaPath:"#/properties/daire_adlari/type",keyword:"type",params:{type: "array"},message:"must be array"}];
return false;
}
}
var valid1 = _errs11 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.tarih_min !== undefined){
let data5 = data.tarih_min;
const _errs15 = errors;
const _errs16 = errors;
if(errors === _errs16){
if(errors === _errs16){
if(typeof data5 === "string"){
if(!pattern7.test(data5)){
validate180.errors = [{instancePath:instancePath+"/tarih_min",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data5))){
validate180.errors = [{instancePath:instancePath+"/tarih_min",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate180.errors = [{instancePath:instancePath+"/tarih_min",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid1 = _errs15 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.tarih_max !== undefined){
let data6 = data.tarih_max;
const _errs18 = errors;
const _errs19 = errors;
if(errors === _errs19){
if(errors === _errs19){
if(typeof data6 === "string"){
if(!pattern7.test(data6)){
validate180.errors = [{instancePath:instancePath+"/tarih_max",schemaPath:"zarf.schema.json#/$defs/Tarih/pattern",keyword:"pattern",params:{pattern: "^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"},message:"must match pattern \""+"^[1-9][0-9]{3}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"+"\""}];
return false;
}
else {
if(!(formats0.validate(data6))){
validate180.errors = [{instancePath:instancePath+"/tarih_max",schemaPath:"zarf.schema.json#/$defs/Tarih/format",keyword:"format",params:{format: "date"},message:"must match format \""+"date"+"\""}];
return false;
}
}
}
else {
validate180.errors = [{instancePath:instancePath+"/tarih_max",schemaPath:"zarf.schema.json#/$defs/Tarih/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
var valid1 = _errs18 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.esas_yil !== undefined){
let data7 = data.esas_yil;
const _errs21 = errors;
if(!(((typeof data7 == "number") && (!(data7 % 1) && !isNaN(data7))) && (isFinite(data7)))){
validate180.errors = [{instancePath:instancePath+"/esas_yil",schemaPath:"#/properties/esas_yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs21){
if((typeof data7 == "number") && (isFinite(data7))){
if(data7 < 1 || isNaN(data7)){
validate180.errors = [{instancePath:instancePath+"/esas_yil",schemaPath:"#/properties/esas_yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid1 = _errs21 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.esas_sira !== undefined){
let data8 = data.esas_sira;
const _errs23 = errors;
if(!(((typeof data8 == "number") && (!(data8 % 1) && !isNaN(data8))) && (isFinite(data8)))){
validate180.errors = [{instancePath:instancePath+"/esas_sira",schemaPath:"#/properties/esas_sira/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs23){
if((typeof data8 == "number") && (isFinite(data8))){
if(data8 < 1 || isNaN(data8)){
validate180.errors = [{instancePath:instancePath+"/esas_sira",schemaPath:"#/properties/esas_sira/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid1 = _errs23 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.karar_yil !== undefined){
let data9 = data.karar_yil;
const _errs25 = errors;
if(!(((typeof data9 == "number") && (!(data9 % 1) && !isNaN(data9))) && (isFinite(data9)))){
validate180.errors = [{instancePath:instancePath+"/karar_yil",schemaPath:"#/properties/karar_yil/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs25){
if((typeof data9 == "number") && (isFinite(data9))){
if(data9 < 1 || isNaN(data9)){
validate180.errors = [{instancePath:instancePath+"/karar_yil",schemaPath:"#/properties/karar_yil/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid1 = _errs25 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.karar_sira !== undefined){
let data10 = data.karar_sira;
const _errs27 = errors;
if(!(((typeof data10 == "number") && (!(data10 % 1) && !isNaN(data10))) && (isFinite(data10)))){
validate180.errors = [{instancePath:instancePath+"/karar_sira",schemaPath:"#/properties/karar_sira/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs27){
if((typeof data10 == "number") && (isFinite(data10))){
if(data10 < 1 || isNaN(data10)){
validate180.errors = [{instancePath:instancePath+"/karar_sira",schemaPath:"#/properties/karar_sira/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid1 = _errs27 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.sayfa !== undefined){
let data11 = data.sayfa;
const _errs29 = errors;
if(!(((typeof data11 == "number") && (!(data11 % 1) && !isNaN(data11))) && (isFinite(data11)))){
validate180.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs29){
if((typeof data11 == "number") && (isFinite(data11))){
if(data11 < 0 || isNaN(data11)){
validate180.errors = [{instancePath:instancePath+"/sayfa",schemaPath:"#/properties/sayfa/minimum",keyword:"minimum",params:{comparison: ">=", limit: 0},message:"must be >= 0"}];
return false;
}
}
}
var valid1 = _errs29 === errors;
}
else {
var valid1 = true;
}
if(valid1){
if(data.boyut !== undefined){
let data12 = data.boyut;
const _errs31 = errors;
if(!(((typeof data12 == "number") && (!(data12 % 1) && !isNaN(data12))) && (isFinite(data12)))){
validate180.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/type",keyword:"type",params:{type: "integer"},message:"must be integer"}];
return false;
}
if(errors === _errs31){
if((typeof data12 == "number") && (isFinite(data12))){
if(data12 < 1 || isNaN(data12)){
validate180.errors = [{instancePath:instancePath+"/boyut",schemaPath:"#/properties/boyut/minimum",keyword:"minimum",params:{comparison: ">=", limit: 1},message:"must be >= 1"}];
return false;
}
}
}
var valid1 = _errs31 === errors;
}
else {
var valid1 = true;
}
}
}
}
}
}
}
}
}
}
}
}
}
else {
validate180.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate180.errors = vErrors;
return errors === 0;
}
validate180.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const yargitay__getir = validate181;
const schema278 = {"description":"Yargıtay karar metni gövdesi = adaptör `getir` parametreleri. uuid bir arama sonucundaki karar kimliğidir (`yargitay:<uuid>`'den ayrıştırılır); üretilmez ve sırayla taranmaz.","type":"object","additionalProperties":false,"required":["uuid"],"properties":{"uuid":{"type":"string","pattern":"^[A-Za-z0-9-]{1,64}$"}}};

function validate181(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate181.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.uuid === undefined) && (missing0 = "uuid")){
validate181.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "uuid")){
validate181.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.uuid !== undefined){
let data0 = data.uuid;
const _errs2 = errors;
if(errors === _errs2){
if(typeof data0 === "string"){
if(!pattern104.test(data0)){
validate181.errors = [{instancePath:instancePath+"/uuid",schemaPath:"#/properties/uuid/pattern",keyword:"pattern",params:{pattern: "^[A-Za-z0-9-]{1,64}$"},message:"must match pattern \""+"^[A-Za-z0-9-]{1,64}$"+"\""}];
return false;
}
}
else {
validate181.errors = [{instancePath:instancePath+"/uuid",schemaPath:"#/properties/uuid/type",keyword:"type",params:{type: "string"},message:"must be string"}];
return false;
}
}
}
}
}
}
else {
validate181.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate181.errors = vErrors;
return errors === 0;
}
validate181.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};

export const yargitay__sozluk = validate182;
const schema279 = {"description":"Yargıtay sözlüğü gövdesi = adaptör `sozluk` parametreleri: başlık → uuid eşlemesi (24 saat önbellekli). Yanıt {\"sonuc\": {\"sozluk\": {...}}} biçimindedir.","type":"object","additionalProperties":false,"required":["ad"],"properties":{"ad":{"enum":["mahkeme-turleri","daireler"]}}};

function validate182(data, {instancePath="", parentData, parentDataProperty, rootData=data, dynamicAnchors={}}={}){
let vErrors = null;
let errors = 0;
const evaluated0 = validate182.evaluated;
if(evaluated0.dynamicProps){
evaluated0.props = undefined;
}
if(evaluated0.dynamicItems){
evaluated0.items = undefined;
}
if(errors === 0){
if(data && typeof data == "object" && !Array.isArray(data)){
let missing0;
if((data.ad === undefined) && (missing0 = "ad")){
validate182.errors = [{instancePath,schemaPath:"#/required",keyword:"required",params:{missingProperty: missing0},message:"must have required property '"+missing0+"'"}];
return false;
}
else {
const _errs1 = errors;
for(const key0 in data){
if(!(key0 === "ad")){
validate182.errors = [{instancePath,schemaPath:"#/additionalProperties",keyword:"additionalProperties",params:{additionalProperty: key0},message:"must NOT have additional properties"}];
return false;
break;
}
}
if(_errs1 === errors){
if(data.ad !== undefined){
let data0 = data.ad;
if(!((data0 === "mahkeme-turleri") || (data0 === "daireler"))){
validate182.errors = [{instancePath:instancePath+"/ad",schemaPath:"#/properties/ad/enum",keyword:"enum",params:{allowedValues: schema279.properties.ad.enum},message:"must be equal to one of the allowed values"}];
return false;
}
}
}
}
}
else {
validate182.errors = [{instancePath,schemaPath:"#/type",keyword:"type",params:{type: "object"},message:"must be object"}];
return false;
}
}
validate182.errors = vErrors;
return errors === 0;
}
validate182.evaluated = {"props":true,"dynamicProps":false,"dynamicItems":false};
