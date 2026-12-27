import { Duration, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { experimental } from "aws-cdk-lib/aws-cloudfront";
import {
  Color,
  ComparisonOperator,
  MathExpression,
  Metric,
} from "aws-cdk-lib/aws-cloudwatch";
import {
  Alias,
  determineLatestNodeRuntime,
  Function,
  InlineCode,
  LayerVersion,
  Version,
} from "aws-cdk-lib/aws-lambda";

import { AlarmWithAnnotation, LambdaFunctionMonitoring } from "../../../lib";
import { addMonitoringDashboardsToStack } from "../../utils/SnapshotUtil";
import { TestMonitoringScope } from "../TestMonitoringScope";

test("snapshot test: default iterator and no alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
  });
  addMonitoringDashboardsToStack(stack, monitoring);

  // alternative: use reference
  new LambdaFunctionMonitoring(scope, {
    lambdaFunction: Function.fromFunctionAttributes(stack, "DummyFunctionRef", {
      functionArn:
        "arn:aws:lambda:us-west-2:123456789012:function:DummyFunctionRef",
    }),
  });

  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: non-iterator and no alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isIterator: false,
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    isOffsetLag: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addMaxOffsetLagAlarm: {
      Warning: {
        maxOffsetLag: 100,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(15);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
    layers: [
      LayerVersion.fromLayerVersionArn(
        stack,
        "LambdaInsightsEnhancedMonitoring",
        `arn:aws:lambda:us-west-1:580247275435:layer:LambdaInsightsExtension:14`,
      ),
    ],
  });

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
  });

  const lambdaFunctionAlias = lambdaFunction.addAlias("live", {
    provisionedConcurrentExecutions: 1,
  });

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction: lambdaFunctionAlias,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
  });

  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms, alarmPrefix on error dedupeString", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
        overrideAnnotationVisibility: false,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
        overrideAnnotationColor: Color.BROWN,
        overrideAnnotationLabel: "Custom annotation label",
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addEnhancedMonitoringMaxCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringP90CpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringAvgCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringMaxMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringP90MemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringAvgMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringMaxInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(200),
      },
    },
    addEnhancedMonitoringP90InitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(150),
      },
    },
    addEnhancedMonitoringAvgInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(23);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: all alarms, alarmPrefix on latency dedupeString", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: true,
    addFaultRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addLatencyP50Alarm: {
      Warning: {
        maxLatency: Duration.millis(110),
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatency: Duration.millis(220),
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatency: Duration.millis(330),
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatency: Duration.seconds(60),
      },
    },
    addLowTpsAlarm: {
      Warning: {
        minTps: 0,
        datapointsToAlarm: 1,
        comparisonOperatorOverride:
          ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      },
    },
    addHighTpsAlarm: {
      Warning: {
        maxTps: 20,
        datapointsToAlarm: 1,
      },
    },
    addThrottlesRateAlarm: {
      Warning: {
        maxErrorRate: 1,
        datapointsToAlarm: 10,
      },
    },
    addThrottlesCountAlarm: {
      Warning: {
        maxErrorCount: 2,
        datapointsToAlarm: 20,
      },
    },
    addMinInvocationsCountAlarm: {
      Warning: {
        minCount: 5,
        datapointsToAlarm: 30,
      },
    },
    addConcurrentExecutionsCountAlarm: {
      Warning: {
        maxRunningTasks: 10,
      },
    },
    addProvisionedConcurrencySpilloverInvocationsCountAlarm: {
      Critical: {
        maxRunningTasks: 5,
      },
    },
    addMaxIteratorAgeAlarm: {
      Warning: {
        maxAgeInMillis: 1_000_000,
      },
    },
    addEnhancedMonitoringMaxCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringP90CpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringAvgCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringMaxMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringP90MemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringAvgMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringMaxInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(200),
      },
    },
    addEnhancedMonitoringP90InitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(150),
      },
    },
    addEnhancedMonitoringAvgInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(23);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("throws error if attempting to create iterator age alarm if not an iterator", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  expect(
    () =>
      new LambdaFunctionMonitoring(scope, {
        lambdaFunction,
        humanReadableName: "Dummy Lambda for testing",
        alarmFriendlyName: "DummyLambda",
        isIterator: false,
        addMaxIteratorAgeAlarm: {
          Warning: {
            maxAgeInMillis: 1_000_000,
          },
        },
      }),
  ).toThrow(
    "addMaxIteratorAgeAlarm is not applicable if isIterator is not true",
  );
});

test("throws error if attempting to create offsetLag alarm if not an offsetLag Lambda", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  expect(
    () =>
      new LambdaFunctionMonitoring(scope, {
        lambdaFunction,
        humanReadableName: "Dummy Lambda for testing",
        alarmFriendlyName: "DummyLambda",
        addMaxOffsetLagAlarm: {
          Warning: {
            maxOffsetLag: 100,
          },
        },
      }),
  ).toThrow(
    "addMaxOffsetLagAlarm is not applicable if isOffsetLag is not true",
  );
});

test("doesn't create alarms for enhanced Lambda Insights metrics if not enabled", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  let numAlarmsCreated = 0;

  new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    lambdaInsightsEnabled: false,
    addEnhancedMonitoringMaxCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringP90CpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringAvgCpuTotalTimeAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    addEnhancedMonitoringMaxMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringP90MemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringAvgMemoryUtilizationAlarm: {
      Warning: {
        maxUsagePercent: 50,
      },
    },
    addEnhancedMonitoringMaxInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(200),
      },
    },
    addEnhancedMonitoringP90InitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(150),
      },
    },
    addEnhancedMonitoringAvgInitDurationAlarm: {
      Warning: {
        maxDuration: Duration.millis(100),
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  expect(numAlarmsCreated).toStrictEqual(0);
});

test("snapshot test: latency alarms with percentage of timeout with default value", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = Function.fromFunctionArn(
    stack,
    "Function",
    "arn:aws:lambda:us-west-2:123456789012:function:DummyLambda",
  );

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    addLatencyP50Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 50,
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 90,
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 99,
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 80,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(4);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: latency alarms with percentage of timeout with specific timeout", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
    timeout: Duration.seconds(100),
  });

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    addLatencyP50Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 50,
        datapointsToAlarm: 11,
      },
    },
    addLatencyP90Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 90,
        datapointsToAlarm: 22,
      },
    },
    addLatencyP99Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 99,
        datapointsToAlarm: 33,
      },
    },
    addMaxLatencyAlarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 80,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(4);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

test("snapshot test: trimmed mean latency alarms", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = Function.fromFunctionArn(
    stack,
    "Function",
    "arn:aws:lambda:us-west-2:123456789012:function:DummyLambda",
  );

  let numAlarmsCreated = 0;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction,
    humanReadableName: "Dummy Lambda for testing",
    alarmFriendlyName: "DummyLambda",
    addLatencyTM90Alarm: {
      Warning: {
        maxLatency: Duration.millis(150),
        datapointsToAlarm: 3,
      },
    },
    addLatencyTM99Alarm: {
      Warning: {
        maxLatencyPercentageOfTimeout: 90,
        datapointsToAlarm: 22,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(2);
  expect(Template.fromStack(stack)).toMatchSnapshot();
});

/**
 * Asserts the dimensions of every AWS/Lambda metric the monitoring builds:
 * the eight metric factory calls and, with Lambda Insights on, the Duration
 * term of the function cost expression.
 */
function expectAwsLambdaDimensions(
  stack: Stack,
  monitoring: LambdaFunctionMonitoring,
  expected: Record<string, unknown>,
) {
  const metrics = [
    monitoring.invocationCountMetric,
    monitoring.throttlesCountMetric,
    monitoring.faultCountMetric,
    monitoring.maxLatencyMetric,
    monitoring.concurrentExecutionsCountMetric,
    monitoring.provisionedConcurrencySpilloverInvocationsCountMetric,
    monitoring.maxIteratorAgeMetric,
    monitoring.maxOffsetLagMetric,
  ];
  if (monitoring.lambdaInsightsEnabled) {
    const cost = monitoring.enhancedMetricFunctionCostMetric as MathExpression;
    metrics.push(cost.usingMetrics.duration as Metric);
  }
  expect(metrics).toHaveLength(monitoring.lambdaInsightsEnabled ? 9 : 8);
  for (const metric of metrics) {
    expect(stack.resolve((metric as Metric).dimensions)).toStrictEqual(
      expected,
    );
  }
}

function createDummyFunction(stack: Stack) {
  return new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });
}

function importDummyFunction(stack: Stack) {
  return Function.fromFunctionArn(
    stack,
    "Function",
    "arn:aws:lambda:us-west-2:123456789012:function:DummyLambda",
  );
}

test("version: metrics use the bare FunctionName and Resource=<name>:<version>", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = createDummyFunction(stack);
  const version = lambdaFunction.currentVersion;

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction: version,
    humanReadableName: "Dummy Lambda version for testing",
    alarmFriendlyName: "DummyLambdaVersion",
    lambdaInsightsEnabled: true,
    addFaultCountAlarm: {
      Warning: {
        maxErrorCount: 1,
      },
    },
  });
  addMonitoringDashboardsToStack(stack, monitoring);

  const functionName = stack.resolve(lambdaFunction.functionName);
  const expected = {
    FunctionName: functionName,
    Resource: {
      "Fn::Join": ["", [functionName, ":", stack.resolve(version.version)]],
    },
  };
  expectAwsLambdaDimensions(stack, monitoring, expected);

  const template = Template.fromStack(stack);
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    Metrics: Match.arrayWith([
      Match.objectLike({
        MetricStat: Match.objectLike({
          Metric: {
            Namespace: "AWS/Lambda",
            MetricName: "Errors",
            Dimensions: [
              { Name: "FunctionName", Value: expected.FunctionName },
              { Name: "Resource", Value: expected.Resource },
            ],
          },
        }),
      }),
    ]),
  });
  expect(template).toMatchSnapshot();
});

test("latest version: metrics use the bare FunctionName and Resource=<name>:$LATEST", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = createDummyFunction(stack);

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction: lambdaFunction.latestVersion,
    humanReadableName: "Dummy Lambda $LATEST for testing",
    alarmFriendlyName: "DummyLambdaLatest",
  });

  const functionName = stack.resolve(lambdaFunction.functionName);
  expectAwsLambdaDimensions(stack, monitoring, {
    FunctionName: functionName,
    Resource: { "Fn::Join": ["", [functionName, ":$LATEST"]] },
  });
});

test("imported version: metrics use the bare FunctionName and Resource=<name>:<version>", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const version = Version.fromVersionAttributes(stack, "Version", {
    lambda: importDummyFunction(stack),
    version: "3",
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction: version,
    humanReadableName: "Dummy Lambda version for testing",
    alarmFriendlyName: "DummyLambdaVersion",
  });

  expectAwsLambdaDimensions(stack, monitoring, {
    FunctionName: "DummyLambda",
    Resource: "DummyLambda:3",
  });
});

test("imported alias: metrics use the bare FunctionName and Resource=<name>:<alias>", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const alias = Alias.fromAliasAttributes(stack, "Alias", {
    aliasName: "live",
    aliasVersion: Version.fromVersionAttributes(stack, "Version", {
      lambda: importDummyFunction(stack),
      version: "3",
    }),
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction: alias,
    humanReadableName: "Dummy Lambda alias for testing",
    alarmFriendlyName: "DummyLambdaAlias",
    lambdaInsightsEnabled: true,
  });

  expectAwsLambdaDimensions(stack, monitoring, {
    FunctionName: "DummyLambda",
    Resource: "DummyLambda:live",
  });
});

test("constructed alias: metrics keep the dimensions aws-cdk-lib gives the alias", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const alias = createDummyFunction(stack).addAlias("live");

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction: alias,
    humanReadableName: "Dummy Lambda alias for testing",
    alarmFriendlyName: "DummyLambdaAlias",
    lambdaInsightsEnabled: true,
  });
  addMonitoringDashboardsToStack(stack, monitoring);

  expectAwsLambdaDimensions(
    stack,
    monitoring,
    stack.resolve(alias.metricInvocations().dimensions),
  );
});

test("function with unrelated version or aliasName fields: metrics keep the function dimensions", () => {
  class VersionedFunction extends Function {
    readonly version = "1.2.3";
  }
  class NamedFunction extends Function {
    readonly aliasName = "blue";
  }
  for (const FunctionClass of [VersionedFunction, NamedFunction]) {
    const stack = new Stack();

    const scope = new TestMonitoringScope(stack, "Scope");

    const lambdaFunction = new FunctionClass(stack, "Function", {
      runtime: determineLatestNodeRuntime(stack),
      code: InlineCode.fromInline("{}"),
      handler: "Dummy::handler",
    });

    const monitoring = new LambdaFunctionMonitoring(scope, {
      lambdaFunction,
      humanReadableName: "Dummy Lambda for testing",
      alarmFriendlyName: "DummyLambda",
    });

    expectAwsLambdaDimensions(
      stack,
      monitoring,
      stack.resolve(lambdaFunction.metricInvocations().dimensions),
    );
  }
});

test("edge function: metrics keep the dimensions aws-cdk-lib gives the edge function", () => {
  const stack = new Stack(undefined, "Stack", {
    env: { account: "123456789012", region: "us-east-1" },
  });

  const scope = new TestMonitoringScope(stack, "Scope");

  const edgeFunction = new experimental.EdgeFunction(stack, "EdgeFunction", {
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  const monitoring = new LambdaFunctionMonitoring(scope, {
    lambdaFunction: edgeFunction,
    humanReadableName: "Dummy edge function for testing",
    alarmFriendlyName: "DummyEdgeFunction",
  });

  expectAwsLambdaDimensions(
    stack,
    monitoring,
    stack.resolve(edgeFunction.metricInvocations().dimensions),
  );
});
