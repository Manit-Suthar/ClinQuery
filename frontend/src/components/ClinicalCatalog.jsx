import {useState} from "react";

export default function ClinicalCatalog({load, apply, busy}) {
  const [category,setCategory] = useState("");
  const [search,setSearch]=useState("");
  const [concepts,setConcepts]=useState(null);
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  async function find(event){
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const {concepts: entries} = await load("/catalog");
      setConcepts(entries.filter(item =>
        [item.code,item.label,...(item.aliases || []),...item.ingredients].join(" ").toLowerCase().includes(search.trim().toLowerCase())
      ));
    }
    catch(e){ setError(e.message); }
    finally{setPending(false);}
  }
  const visible = concepts?.filter(item => !category || item.system === category);
  return <details className="guide">
    <summary>Search the clinical catalog</summary>
    <form onSubmit={find}>
      <label>Catalog category<select value={category} onChange={e=>setCategory(e.target.value)}>
        <option value="">All concepts</option><option value="SNOMED CT">Diagnoses</option>
        <option value="RxNorm">Medications</option><option value="LOINC / local">Laboratory tests</option>
      </select></label><label>Code or clinical term<input maxLength={120} value={search}
      onChange={e=>setSearch(e.target.value)}/></label>
      <button className="action" disabled={pending || busy}>{pending?"Searching…":"Search catalog"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {concepts && <ul className="clinical-catalog">
      {!visible.length && <li>No publishable match.</li>}
      {visible.map(item=><li key={item.system+item.code}>
        <button disabled={busy} onClick={()=>apply(item)}>{item.label}</button>
        {item.ingredients.map(ingredient=> <button key={ingredient} disabled={busy}
          onClick={()=>apply({system:"Ingredient",ingredient})}>{ingredient} ingredient</button>)}
        <span className="mono">{item.system} {item.code} · {item.patient_count.toLocaleString()} patients · {item.normalization}{item.units?.length ? " · "+item.units.join(", ") : ""}</span>
      </li>)}
    </ul>}
  </details>;
}
