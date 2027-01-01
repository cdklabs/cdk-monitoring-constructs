import { Arn, ArnFormat } from "aws-cdk-lib";
import { CfnFunction, IFunction } from "aws-cdk-lib/aws-lambda";

/**
 * Dimensions of the execution environment metrics that Lambda emits for a function on Managed Instances.
 */
export interface ManagedInstancesDimensions {
  readonly CapacityProviderName: string;
  readonly FunctionName: string;
  readonly Resource: string;
}

/**
 * The version that unqualified invocations of a Managed Instances function run. Lambda creates it for a function made through CloudFormation.
 */
export const LatestPublishedVersion = "$LATEST.PUBLISHED";

/**
 * Dimensions of the $LATEST.PUBLISHED execution environment metrics, read from the function's L1.
 * Returns undefined, instead of throwing, for whatever cannot be read (an imported function, a version, an alias,
 * a function with an ambiguous default child, a configuration that is a token, a capacity provider ARN without a name)
 * and when publishToLatestPublished is the literal false.
 */
export function resolveExecutionEnvironmentDimensions(
  lambdaFunction: IFunction,
): ManagedInstancesDimensions | undefined {
  const capacityProviderName = readCapacityProviderName(lambdaFunction);
  if (!capacityProviderName) {
    return undefined;
  }
  const functionName = lambdaFunction.functionName;
  // The Resource value is built from the documented format <FunctionName>:<FunctionVersion>
  // (https://docs.aws.amazon.com/lambda/latest/dg/lambda-managed-instances-monitoring-metrics.html)
  // and the documented version name $LATEST.PUBLISHED
  // (https://docs.aws.amazon.com/lambda/latest/dg/lambda-managed-instances-version-publishing.html).
  return {
    CapacityProviderName: capacityProviderName,
    FunctionName: functionName,
    Resource: `${functionName}:${LatestPublishedVersion}`,
  };
}

/**
 * Reads the capacity provider name from the function's L1; undefined for whatever cannot be read.
 * The catch covers only this read, so an error from anywhere else still surfaces.
 */
function readCapacityProviderName(
  lambdaFunction: IFunction,
): string | undefined {
  try {
    // throws if there is both a "Resource" and a "Default" child
    const cfnFunction = lambdaFunction.node.defaultChild;
    if (
      !CfnFunction.isCfnFunction(cfnFunction) ||
      cfnFunction.publishToLatestPublished === false
    ) {
      return undefined;
    }

    // a token has none of these properties
    const config = cfnFunction.capacityProviderConfig as
      | CfnFunction.CapacityProviderConfigProperty
      | undefined;
    const managedInstancesConfig =
      config?.lambdaManagedInstancesCapacityProviderConfig as
        | CfnFunction.LambdaManagedInstancesCapacityProviderConfigProperty
        | undefined;
    const capacityProviderArn = managedInstancesConfig?.capacityProviderArn;
    if (typeof capacityProviderArn !== "string") {
      return undefined;
    }

    // arn:<partition>:lambda:<region>:<account-id>:capacity-provider:<name>, throws if it is not an ARN
    return Arn.split(capacityProviderArn, ArnFormat.COLON_RESOURCE_NAME)
      .resourceName;
  } catch {
    return undefined;
  }
}
