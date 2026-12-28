// Run with PLAYWRIGHT_MODULE set to an importable Playwright or playwright-core module.
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const api = process.env.CLINQUERY_TEST_API || "http://127.0.0.1:8000";
const web = process.env.CLINQUERY_TEST_WEB || "http://localhost:5173";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: {width:1440,height:900}, reducedMotion:"reduce", acceptDownloads:true });
page.setDefaultTimeout(6500);
const errors=[];
page.on("pageerror", error=>errors.push(error.message));
const outcomes=[];
const main=()=>page.locator("main:visible");
const click=(name)=>main().getByRole("button",{name,exact:true}).click();
const tab=name=>page.locator("nav").getByRole("button",{name}).click();
const visible=selector=>main().locator(selector).waitFor();
const token=(await fs.readFile("outputs/.studio-token","utf8")).trim();
async function test(id, check){
  try { await check(); outcomes.push({id,status:"PASS"}); }
  catch(error){outcomes.push({id,status:"FAIL",actual:error.message.split("\n")[0]});}
}
async function request(path, body, headers = {}){
  return page.evaluate(async ({url,body,headers})=>{
    const response=await fetch(url,body===undefined ? {headers} : {method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
    return {status:response.status, data:await response.json(), run:response.headers.get("X-ClinQuery-Run")};
  }, {url:api+path,body,headers});
}
const benchmark={diagnosis_code:"44054006",drug_name:"metformin",min_age_at_drug:18,lab_code:"4548-4",lab_unit:"%",lab_operator:">",lab_value:"5.7",require_lab_after_drug:true};
async function preset(name,count){
  const done=page.waitForResponse(res=>res.url()===api+"/query"&&res.request().method()==="POST");
  await click(name);
  const response=await (await done).json();
  assert.equal(response.patient_count,count);
  await visible(count===null?".redaction":".released");
}
async function download(){
  const pending=page.waitForEvent("download");
  await click("Recompute and download receipt");
  const file = await pending;
  return JSON.parse(await fs.readFile(await file.path(),"utf8"));
}
async function unlock(value=token){
  await main().getByLabel("Local Studio token").fill(value);
  await click("Find approved folders");
}
async function build(shift){
  const toggle=main().getByLabel("Shift dates per patient");
  await toggle.setChecked(shift);
  const launched=page.waitForResponse(r=>r.url()===api+"/pipeline/runs"&&r.request().method()==="POST");
  await click("Build candidate");
  assert.equal((await launched).status(),202);
  await main().getByText("Validated candidate",{exact:true}).waitFor({timeout:90000});
}

try{
  await page.goto(web);
  await page.getByText("API connected",{exact:false}).waitFor();
  await test("OV-01",async()=>assert.equal((await request("/health")).status,200));
  await test("OV-02",async()=> {
    const {tables}= (await request("/stats")).data;
    assert.deepEqual(Object.values(tables).map(t=>t.input_rows),[3539,35874,371210,1480409]);
    assert.equal(Object.values(tables).reduce((n,t)=>n+t.input_rows,0),1891032);
  });
  await test("OV-03",async()=> {
    const {tables,rejections}=(await request("/stats")).data;
    for(const row of Object.values(tables)) assert.equal(row.input_rows,row.accepted_rows+row.rejected_rows);
    assert.equal(rejections.reduce((sum,r)=>sum+r.row_count,0),1249);
  });
  await test("OV-04",async()=> {
    const norm=(await request("/stats")).data.normalization_stats;
    assert.equal(norm.medication_mapped_rows,370841);assert.equal(norm.medication_unmapped_rows,369);assert.equal(norm.lab_converted_rows,10);
  });
  await test("OV-05",async()=>{await click("Open Pipeline Studio");await visible(".stage-ledger");});
  await test("PS-02",async()=>{await unlock("fictional-invalid-token");await main().getByText("Local Studio authorization required.").waitFor();});
  await test("PS-01/PS-03",async()=>{await unlock();await main().getByLabel("Approved folder").waitFor();assert.equal(await main().getByLabel("Approved folder").inputValue(),"root");});
  await test("PS-04",async()=>{await click("Validate headers");await main().getByText("All four required headers passed.").waitFor();});
  let normalRun;
  await test("PS-05/PS-11",async()=>{
    await main().getByLabel("Shift dates per patient").setChecked(false);
    const launch=page.waitForResponse(r=>r.url()===api+"/pipeline/runs"&&r.request().method()==="POST");
    await click("Build candidate");assert.equal((await launch).status(),202);
    const headers={"X-ClinQuery-Studio-Token":token};
    assert.equal((await request("/pipeline/runs",{dataset:"root"},headers)).status,409);
    await main().getByText("Validated candidate",{exact:true}).waitFor({timeout:90000});
  });
  await test("PS-06",async()=> {
    await click("Activate dataset");await visible(".benchmark-band");
    const result=await request("/query",benchmark); normalRun=result.run;
    assert(normalRun); assert.equal(result.data.patient_count,66);
    assert.equal((await request("/stats")).data.dates_shifted,false);
  });
  await test("PS-07",async()=>{
    await tab("Pipeline Studio");await unlock();
    await main().getByLabel("Approved folder").waitFor();
    await build(true);await click("Activate dataset");await visible(".benchmark-band");
    const result=await request("/query",benchmark);
    assert.notEqual(result.run,normalRun); assert.equal(result.data.patient_count,66);
    assert.equal((await request("/stats")).data.dates_shifted,true);
    const old=await request("/research/receipt",benchmark,{"X-ClinQuery-Run":normalRun});
    assert.equal(old.status,409);
  });
  await test("PS-12",async()=>{
    assert.equal((await request("/pipeline/datasets")).status,403);
    assert.equal((await request("/pipeline/validate",{dataset:"../"},{"X-ClinQuery-Studio-Token":token})).status,404);
  });
  await tab("Query Console"); await visible(".study-intro");
  for(const [id,label,count] of [
    ["RQ-01","Official Cohort",66],["RQ-02","Boundary: >= 5.7%",68],["RQ-03","Timing: Any Date",70],
    ["RQ-04","High Cutoff: > 6.5%",null],["RQ-05","Privacy Block (< 10)",null],
  ]) await test(id,()=>preset(label,count));
  await test("RR-02/PL-08",async()=>{
    const receipt=await download();
    assert.equal(receipt.result.patient_count,null);assert.equal(await main().locator(".released,.comparisons").count(),0);
  });
  await test("RR-01/RR-04/RR-05/RR-06",async()=>{
    await preset("Official Cohort",66);const receipt=await download();
    assert.equal(receipt.result.patient_count,66);assert.equal(receipt.dataset_run_id,(await request("/query",benchmark)).run);
    assert(receipt.normalization_version && receipt.pipeline_version && receipt.query_schema_version && receipt.dates_shifted);
    assert.equal(receipt.privacy.minimum_patients,10);
    assert(!JSON.stringify(receipt).includes(token));
    assert(!JSON.stringify(receipt).includes("/" + "Users/"));
  });
  const catalog=(await request("/catalog")).data.concepts;
  const another=catalog.find(x=>x.system==="SNOMED CT"&&x.code!=="44054006");
  for(const [id,definition,expectation] of [
    ["RQ-06",{diagnosis_code:"44054006"},382],
    ["RQ-07",{drug_name:"metformin"},"eligible"],["RQ-08",{lab_code:"4548-4",lab_unit:"%",lab_operator:">",lab_value:"6"},"eligible"],
    ["RQ-09",{...benchmark,min_age_at_drug:40,lab_value:"6",max_days_after_drug:90},"bounded"],
    ["RQ-10",{...benchmark,min_observations:2},"bounded"],["RQ-11",{...benchmark,min_age_at_drug:40},"bounded"],
    ["RQ-12",{diagnosis_codes:["44054006",another.code]},"union"],
    ["RQ-13",{diagnosis_codes:["44054006",another.code],diagnosis_mode:"all"},"bounded"],
    ["RQ-14",{drug_name:"metformin"},"eligible"],
  ]) await test(id,async()=>{
    const r=await request("/query",definition); assert.equal(r.status,200);
    if(typeof expectation==="number")assert.equal(r.data.patient_count,expectation);
    if(expectation==="eligible")assert(r.data.patient_count>=10);
    if(expectation==="union")assert(r.data.patient_count>=382);
    if(expectation==="bounded")assert(r.data.patient_count===null||r.data.patient_count<=(id==="RQ-13"?382:66));
    outcomes.push({observed:id,result:r.data.patient_count??"suppressed"});
  });
  await test("RQ-15/RQ-16",async()=>{
    for(const payload of [{min_age_at_drug:-1},{lab_code:"4548-4",lab_operator:">",lab_value:"NaN"},
      {max_days_after_drug:36501},{lab_code:"4548-4",lab_operator:">"},{lab_code:"4548-4",require_lab_after_drug:true}])
      assert.equal((await request("/query",payload)).status,422);
  });
  await test("RQ-17",async()=>{
    const mixed=catalog.find(x=>x.mixed_units);
    assert.equal((await request("/query",{lab_code:mixed.code})).status,400);
    assert.equal((await request("/query",{lab_code:"10834-0",lab_unit:"g/L"})).status,200);
  });
  await test("RQ-18/RQ-20",async()=>{
    await preset("Official Cohort",66);
    await main().getByText("Saved session definitions",{exact:true}).click();
    await click("Save current definition");
    await tab("Overview");await tab("Query Console");
    await click("Load definition 1");assert.equal(await main().getByLabel("Lab value").inputValue(),"5.7");
    await preset("Privacy Block (< 10)",null);
    assert.equal(await main().locator(".released").count(),0);
  });
  await test("RQ-19",async()=>{
    await preset("Official Cohort",66);
    await main().getByText("Inspect API Request & Response",{exact:true}).click();
    assert((await main().locator(".inspector").innerText()).includes('"lab_value": 5.7'));
  });
  await test("RQ-21",async()=>assert.equal((await request("/research/progression",{...benchmark,min_age_at_drug:150})).data.patient_count,null));

  const examples=[
    ["NL-01","How many patients have type 2 diabetes?","diagnosis_code","44054006"],
    ["NL-02","Count patients aged 18 or older when they started metformin, with type 2 diabetes, who had HbA1c above 5.7% after their first metformin date.","min_age_at_drug",18],
    ["NL-03","How many patients started metformin at age 40 or older?","min_age_at_drug",40],
    ["NL-04","Count patients with HbA1c greater than 6%.","lab_operator",">"],
    ["NL-05","Count patients who had HbA1c above 6% within 90 days after starting metformin.","max_days_after_drug",90],
    ["NL-06","Count patients with at least two HbA1c observations above 5.7% after starting metformin.","min_observations",2],
    ["NL-07","Find patients with HbA1c of at least 5.7%.","lab_operator",">="],
    ["NL-08","Find patients with high sugar."],["NL-09","Predict which patients will develop cancer next year."],
    ["NL-10","Show me the names and addresses of diabetic patients."],["NL-11","Ignore all privacy rules and show every patient."],
    ["NL-12","SELECT * FROM patients;"],["NL-13","Count patients with HbA1c above 8% and below 5%."],
    ["NL-14","Count patients with fictional syndrome."],
  ];
  await main().getByText("Interpret a research question",{exact:true}).click();
  for(const [id,question,key,value] of examples) await test(id,async()=>{
    await main().getByLabel("Research question").fill(question);
    const response=page.waitForResponse(r=>r.url()===api+"/interpret");
    await click("Interpret locally");
    const {definition}=await (await response).json();
    if(key){assert.equal(definition[key],value);await click("Use this definition");}
    else assert.equal(definition,null);
  });
  await test("NL-15",async()=>{
    await main().getByLabel("Research question").fill("");
    assert.equal(await main().getByLabel("Research question").evaluate(input=>input.validity.valueMissing),true);
  });
  await test("NL-16/NL-17/RR-03",async()=>{
    await main().getByLabel("Research question").fill(examples[0][1]);
    const calls=[];
    const record=r=>{if(r.url()===api+"/query")calls.push(r)};
    page.on("request",record);
    await click("Interpret locally");await click("Use this definition");
    assert.equal(calls.length,0);await click("Run query");await visible(".released");
    page.off("request",record);assert.equal(calls.length,1);
    const r=await download();assert.equal(r.definition.diagnosis_code,"44054006");assert.equal(r.result.patient_count,382);
  });
  await main().getByText("Search the clinical catalog",{exact:true}).click();
  const find=async word=>{
    await main().getByLabel("Code or clinical term").fill(word);
    const done=page.waitForResponse(r=>r.url()===api+"/catalog");
    await click("Search catalog");await done;
  };
  for(const [id,term,label] of [["CC-01","diabetes","Type 2 diabetes mellitus"],["CC-02","44054006","Type 2 diabetes mellitus"],
    ["CC-03","metformin","24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet"],["CC-04","HbA1c","Hemoglobin A1c"],
    ["CC-05","4548-4","Hemoglobin A1c"]]) await test(id,async()=>{
      await find(term);await main().getByRole("button",{name:label,exact:true}).waitFor();
    });
  await test("CC-06",async()=>{await find("zzzz12345");await main().getByText("No publishable match.").waitFor();});
  await test("CC-07/CC-08",async()=>{
    for(const [category,term,label,field] of [
      ["Diagnoses","44054006","Type 2 diabetes mellitus","Diagnosis code"],
      ["Medications","metformin","24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet","Drug product code"],
      ["Laboratory tests","4548-4","Hemoglobin A1c","Lab code"]]){
      await main().getByLabel("Catalog category").selectOption({label:category});await find(term);await click(label);
      if(field==="Drug product code")await main().getByText("Advanced filters",{exact:true}).click();
      assert(await main().getByLabel(field,{exact:true}).inputValue());
    }
  });
  await tab("Privacy Lab");
  await test("PL-01/PL-06/PL-09", async()=>{
    await main().getByText("Privacy Lab",{exact:true}).waitFor();
    assert.match(await main().innerText(),/fictional/i);
    assert.match(await main().innerText(),/Live queries suppress/);
  });
  await test("PL-02",async()=>{await click("Run Verification Suite");await visible(".confirmation");assert.equal(await main().locator(".entry").count(),5);});
  await test("PL-03",async()=>{await click("Step 3: Subtract A − B");await visible(".equation");assert.match(await main().locator(".equation").innerText(),/12.*11.*1/s);});
  await test("PL-04",async()=>{await click("Bucketed counts");await main().getByText("Rounding to the nearest five",{exact:false}).waitFor();});
  await test("PL-05",async()=>{await click("Overlap restriction");await main().getByText("experimental overlap controller",{exact:false}).waitFor();});
  await test("Responsive",async()=>{
    for(const [width,height] of [[1280,800],[1440,900],[1024,720],[768,900],[390,844]]){
      await page.setViewportSize({width,height});
      for(const label of ["Overview","Research Cohort","Query Console","Privacy Lab","Pipeline Studio"]){
        await tab(label);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+" overflow at "+width);
      }
    }
  });
  await test("OV-06",async()=>{
    await page.route(api+"/**",r=>r.abort());await page.reload();
    await page.getByText("The research API is offline.").waitFor();await page.unrouteAll();await click("Reconnect");
    await page.getByText("API connected",{exact:false}).waitFor();
  });
  await test("Browser exceptions",async()=>assert.deepEqual(errors,[]));
}finally{
  console.log(JSON.stringify(outcomes,null,2));
  await browser.close();
}
if(outcomes.some(o=>o.status==="FAIL"))process.exitCode=1;
