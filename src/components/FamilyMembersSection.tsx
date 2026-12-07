import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Users, Trash2, Loader2 } from "lucide-react";
import { familyMembers } from "../api";
import type { FamilyMember } from "../api";

// Read-only list. Your own details are edited in the profile form above; every family
// member edits their own details from their own login. You can still book for them.
export default function FamilyMembersSection() {
  const [list, setList] = useState<FamilyMember[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    try { setList(await familyMembers.list()); }
    catch { /* ignore */ }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  async function remove(m: FamilyMember) {
    if (!window.confirm("Remove " + m.name + "?")) return;
    try {
      await familyMembers.remove(m.id);
      toast.success("Removed");
      await load();
    } catch (err: any) {
      toast.error(err?.message || "Could not remove");
    }
  }

  const hasOthers = list.some(m => m.relation !== "Self");

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 mt-4">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-teal-600" />
          <p className="text-sm font-medium text-gray-900">Family Members</p>
        </div>
      </div>

      {loading ? (
        <div className="py-3 text-center"><Loader2 className="w-5 h-5 animate-spin text-teal-500 mx-auto" /></div>
      ) : (
        <div className="space-y-2">
          {list.length === 0 && (
            <p className="text-xs text-gray-500">Family members appear here when they register with your phone number and you approve the request.</p>
          )}
          {list.map(m => (
            <div key={m.id} className="flex items-center justify-between gap-2 border border-gray-100 rounded-xl p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  <span className="text-teal-600">{m.relation}</span> - {m.name}
                </p>
                <p className="text-xs text-gray-500">
                  {[m.age ? m.age + " yrs" : "", m.gender, m.bloodGroup].filter(Boolean).join(" | ")}
                </p>
              </div>
              {m.relation !== "Self" && (
                <button type="button" aria-label="Remove" onClick={() => void remove(m)}
                  className="shrink-0 p-2 text-gray-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
              )}
            </div>
          ))}
          {hasOthers && (
            <p className="text-xs text-gray-500 pt-1">
              Each person edits their own details from their own login. You can still book for them.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
