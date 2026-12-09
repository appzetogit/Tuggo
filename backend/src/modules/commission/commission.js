import mongoose from 'mongoose';

const ruleSchema = new mongoose.Schema(
  {
    scope: { type: String, enum: ['category', 'model'], required: true },
    key: { type: String, required: true }, // category ka naam ya model id
    percent: { type: Number, required: true, min: 0, max: 100 },
  },
  { timestamps: true },
);
ruleSchema.index({ scope: 1, key: 1 }, { unique: true });

export const CommissionRule = mongoose.model('CommissionRule', ruleSchema);

// Priority: model -> category -> global default
export async function commissionFor(model, settings) {
  const rules = await CommissionRule.find({
    $or: [
      { scope: 'model', key: String(model._id) },
      { scope: 'category', key: model.category },
    ],
  });
  const rule = rules.find((r) => r.scope === 'model') ?? rules[0];
  return rule
    ? { percent: rule.percent, source: rule.scope }
    : { percent: settings.defaultCommissionPercent, source: 'global' };
}
