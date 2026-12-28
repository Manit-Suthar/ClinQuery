const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const number = formatter.format;
export const indexLabel = (index) => String(index + 1).padStart(2, "0");

// Intermediate animated values can be mistaken for research results.
export default function Count({ value }) {
  return <span>{number(value)}</span>;
}
