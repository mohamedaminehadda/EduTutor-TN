export function Titre({ titre, description }: { titre: string; description: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold">{titre}</h1>
      <p className="mt-1 text-slate-600">{description}</p>
    </div>
  );
}
