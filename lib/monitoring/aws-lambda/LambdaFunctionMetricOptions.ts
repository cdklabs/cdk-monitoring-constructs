import { MetricOptions } from "aws-cdk-lib/aws-cloudwatch";
import { IAlias, IFunction, IVersion } from "aws-cdk-lib/aws-lambda";

/**
 * Metric options that point the metrics of a Lambda version or alias at the
 * series CloudWatch publishes for it: the bare `FunctionName` and
 * `Resource = <function name>:<version or alias name>`.
 *
 * `aws-cdk-lib` gives a `Version` (`currentVersion` and `latestVersion`
 * included) and every imported version or alias the qualified name as
 * `FunctionName` and no `Resource`, which matches no series. See
 * aws/aws-cdk#39343 (this symptom, open, behind a feature flag) and
 * aws/aws-cdk#14248 (the older ARN-valued `Resource`).
 *
 * `fn.latestVersion` gets `Resource = <function name>:$LATEST`, which carries
 * only the invocations that name the `$LATEST` qualifier; unqualified
 * invocations are published under `Resource = <function name>`, so monitor
 * the `Function` to see them.
 *
 * Anything else, a plain function included, keeps the dimensions
 * `aws-cdk-lib` gives it.
 */
export function lambdaFunctionMetricOptions(
  lambdaFunction: IFunction,
): MetricOptions {
  if (isAlias(lambdaFunction)) {
    return qualifiedMetricOptions(
      lambdaFunction.version.lambda,
      lambdaFunction.aliasName,
    );
  }
  if (
    isVersion(lambdaFunction) &&
    // A cloudfront.experimental.EdgeFunction implements IVersion but reports
    // the bare function name and sends its metrics to its function; leave it.
    lambdaFunction.functionName !== lambdaFunction.lambda.functionName
  ) {
    return qualifiedMetricOptions(
      lambdaFunction.lambda,
      lambdaFunction.version,
    );
  }
  return {};
}

function qualifiedMetricOptions(
  lambda: IFunction,
  qualifier: string,
): MetricOptions {
  return {
    dimensionsMap: {
      FunctionName: lambda.functionName,
      Resource: `${lambda.functionName}:${qualifier}`,
    },
  };
}

function isAlias(lambdaFunction: IFunction): lambdaFunction is IAlias {
  const alias = lambdaFunction as Partial<IAlias>;
  return (
    typeof alias.aliasName === "string" && isFunction(alias.version?.lambda)
  );
}

function isVersion(lambdaFunction: IFunction): lambdaFunction is IVersion {
  const version = lambdaFunction as Partial<IVersion>;
  return typeof version.version === "string" && isFunction(version.lambda);
}

function isFunction(candidate: unknown): candidate is IFunction {
  return typeof (candidate as Partial<IFunction>)?.functionName === "string";
}
