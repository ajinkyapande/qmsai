import { equipmentStatus } from "@qms/eqp";
import type { StepCheck } from "@qms/ops";
import { validationStatus } from "@qms/val";

/**
 * Production step checks (OPS-REQ-003): composed in the app from EQP and VAL so that OPS imports no other plugin.
 * Equipment named on a step must be registered and usable on the day; a step's validated process must be validated.
 */
const equipmentUsable: StepCheck = async (client, { equipment, on }) => {
  const problems: string[] = [];
  for (const number of equipment) {
    const id = (await client.query<{ id: string }>(`SELECT id FROM eqp.equipment WHERE number = $1`, [number])).rows[0]?.id;
    if (id === undefined) problems.push(`${number}: not in the equipment register`);
    else {
      const status = await equipmentStatus(client, { equipmentId: id, on });
      if (status !== "usable") problems.push(`${number}: ${status.replace(/_/g, " ")}`);
    }
  }
  return problems;
};

const processValidated: StepCheck = async (client, { step, on }) => {
  if (step.validatedItem === undefined) return [];
  const id = (await client.query<{ id: string }>(`SELECT id FROM val.item WHERE number = $1`, [step.validatedItem])).rows[0]?.id;
  if (id === undefined) return [`${step.validatedItem}: not in the validation register`];
  const status = await validationStatus(client, { itemId: id, on });
  return status === "validated" ? [] : [`${step.validatedItem}: ${status.replace(/_/g, " ")}`];
};

export const STEP_CHECKS: StepCheck[] = [equipmentUsable, processValidated];
