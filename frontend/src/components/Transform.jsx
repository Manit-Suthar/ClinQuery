import { ArrowRight, Database, Lock, ShieldCheck } from "lucide-react";
import { motion } from "framer-motion";

export default function Transform() {
  return (
    <section className="transform">
      <div className="between">
        <h2>
          <Lock />
          Privacy transform
        </h2>
        <span className="mono">Fictional example row · Not real data</span>
      </div>
      <div className="transform-strip">
        <div>
          <h3 className="mono">
            <Database />
            Raw input
          </h3>
          <code>
            FIRST: "Asha" · LAST: "Verma"
            <br />
            SSN: "000-00-0000"
            <br />
            ADDRESS: "12 Sample St"
            <br />
            Id: "P-1042" · ENCOUNTER: "ENC-88"
            <br />
            PAYER: "Demo plan" · BIRTHDATE: 2000-04-15
          </code>
        </div>
        <div className="transform-step blueprint">
          <motion.div initial={{ x: -16 }} animate={{ x: 0 }}>
            <Lock /> <ArrowRight />
          </motion.div>
          HMAC-SHA256 + Column Strip
        </div>
        <div>
          <h3 className="mono">
            <ShieldCheck />
            Clean store
          </h3>
          <code>
            Id: "hmac_a9f3…7c21" (preview)
            <br />
            BIRTHDATE: 2000-04-15
            <br />
            adult_date: 2018-04-15
          </code>
          <div className="alert mono">
            <s>PII · ENCOUNTER · PAYER</s> REMOVED
          </div>
        </div>
      </div>
    </section>
  );
}
