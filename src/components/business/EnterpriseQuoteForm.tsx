import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { submitEnterpriseQuoteRequest } from "@/lib/contact.functions";

const employeeBands = ["1-50", "51-200", "201-1000", "1001-5000", "5000+"] as const;
const aiUserBands = ["1-25", "26-100", "101-500", "501-2000", "2000+"] as const;

const SUCCESS_MESSAGE = "Thank you. Our Enterprise Team will contact you shortly.";

/**
 * Enterprise quote request form. Validated client-side and re-validated
 * server-side in `submitEnterpriseQuoteRequest`. Can be mounted on the
 * pricing/business page below the Enterprise plan, and on /contact.
 */
export function EnterpriseQuoteForm() {
  const [numberOfEmployees, setNumberOfEmployees] = useState<string>("");
  const [expectedAiUsers, setExpectedAiUsers] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const form = e.currentTarget;
    const fd = new FormData(form);

    if (!numberOfEmployees || !expectedAiUsers) {
      setError("Please select number of employees and expected AI users.");
      return;
    }

    setSending(true);
    try {
      await submitEnterpriseQuoteRequest({
        data: {
          fullName: String(fd.get("fullName") ?? ""),
          companyName: String(fd.get("companyName") ?? ""),
          position: String(fd.get("position") ?? ""),
          businessEmail: String(fd.get("businessEmail") ?? ""),
          phoneNumber: String(fd.get("phoneNumber") ?? ""),
          country: String(fd.get("country") ?? ""),
          companyWebsite: String(fd.get("companyWebsite") ?? ""),
          numberOfEmployees,
          expectedAiUsers,
          message: String(fd.get("message") ?? ""),
        },
      });
      setSent(true);
      form.reset();
      setNumberOfEmployees("");
      setExpectedAiUsers("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "We couldn't submit that just now — please email hello@bqsqwadai.com instead.",
      );
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="panel p-7 text-center sm:p-9">
        <p className="text-sm font-medium text-neon">{SUCCESS_MESSAGE}</p>
      </div>
    );
  }

  return (
    <form className="panel space-y-5 p-7 sm:p-9" onSubmit={handleSubmit}>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="eq-fullName">Full Name</Label>
          <Input id="eq-fullName" name="fullName" required minLength={2} maxLength={120} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-companyName">Company Name</Label>
          <Input id="eq-companyName" name="companyName" required minLength={2} maxLength={160} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-position">Position</Label>
          <Input id="eq-position" name="position" required minLength={2} maxLength={120} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-businessEmail">Business Email</Label>
          <Input
            id="eq-businessEmail"
            name="businessEmail"
            type="email"
            required
            maxLength={200}
            placeholder="you@company.com"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-phoneNumber">Phone Number</Label>
          <Input
            id="eq-phoneNumber"
            name="phoneNumber"
            type="tel"
            required
            minLength={6}
            maxLength={30}
            placeholder="+1 555 000 0000"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-country">Country</Label>
          <Input id="eq-country" name="country" required minLength={2} maxLength={80} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-companyWebsite">Company Website (optional)</Label>
          <Input
            id="eq-companyWebsite"
            name="companyWebsite"
            type="url"
            maxLength={200}
            placeholder="https://company.com"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-numberOfEmployees">Number of Employees</Label>
          <Select value={numberOfEmployees} onValueChange={setNumberOfEmployees}>
            <SelectTrigger id="eq-numberOfEmployees">
              <SelectValue placeholder="Select a range" />
            </SelectTrigger>
            <SelectContent>
              {employeeBands.map((band) => (
                <SelectItem key={band} value={band}>
                  {band}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="eq-expectedAiUsers">Expected AI Users</Label>
          <Select value={expectedAiUsers} onValueChange={setExpectedAiUsers}>
            <SelectTrigger id="eq-expectedAiUsers">
              <SelectValue placeholder="Select a range" />
            </SelectTrigger>
            <SelectContent>
              {aiUserBands.map((band) => (
                <SelectItem key={band} value={band}>
                  {band}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="eq-message">Message</Label>
        <Textarea
          id="eq-message"
          name="message"
          required
          minLength={10}
          maxLength={3000}
          rows={5}
          placeholder="Tell us about your enterprise needs..."
        />
      </div>
      <Button type="submit" variant="hero" size="lg" className="w-full" disabled={sending}>
        {sending ? "Submitting..." : "Request Enterprise Quote"}
      </Button>
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </form>
  );
}
