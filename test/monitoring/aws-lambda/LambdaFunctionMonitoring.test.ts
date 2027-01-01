import { Duration, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { Color, ComparisonOperator } from "aws-cdk-lib/aws-cloudwatch";
import {
  determineLatestNodeRuntime,
  Function,
  InlineCode,
  LayerVersion,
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

test("snapshot test: async invocation and no alarms", () => {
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
    isAsync: true,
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
    isAsync: true,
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
    addMaxAsyncEventAgeAlarm: {
      Warning: {
        maxAgeInMillis: 60_000,
      },
    },
    addAsyncEventsDroppedCountAlarm: {
      Warning: {
        maxErrorCount: 1,
      },
    },
    addDeadLetterErrorsCountAlarm: {
      Warning: {
        maxErrorCount: 2,
      },
    },
    addDestinationDeliveryFailuresCountAlarm: {
      Warning: {
        maxErrorCount: 3,
      },
    },
    useCreatedAlarms: {
      consume(alarms: AlarmWithAnnotation[]) {
        numAlarmsCreated = alarms.length;
      },
    },
  });

  addMonitoringDashboardsToStack(stack, monitoring);
  expect(numAlarmsCreated).toStrictEqual(19);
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

test("throws error if attempting to create async alarms if isAsync is not true", () => {
  const stack = new Stack();

  const scope = new TestMonitoringScope(stack, "Scope");

  const lambdaFunction = new Function(stack, "Function", {
    functionName: "DummyLambda",
    runtime: determineLatestNodeRuntime(stack),
    code: InlineCode.fromInline("{}"),
    handler: "Dummy::handler",
  });

  const asyncAlarms = {
    addMaxAsyncEventAgeAlarm: { Warning: { maxAgeInMillis: 60_000 } },
    addAsyncEventsDroppedCountAlarm: { Warning: { maxErrorCount: 0 } },
    addDeadLetterErrorsCountAlarm: { Warning: { maxErrorCount: 0 } },
    addDestinationDeliveryFailuresCountAlarm: { Warning: { maxErrorCount: 0 } },
  };

  for (const [propName, alarm] of Object.entries(asyncAlarms)) {
    expect(
      () =>
        new LambdaFunctionMonitoring(scope, {
          lambdaFunction,
          humanReadableName: "Dummy Lambda for testing",
          alarmFriendlyName: "DummyLambda",
          [propName]: alarm,
        }),
    ).toThrow(`${propName} is not applicable if isAsync is not true`);
  }
});

test("async event age alarm dedupe string", () => {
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
    isAsync: true,
    addMaxAsyncEventAgeAlarm: { Warning: { maxAgeInMillis: 60_000 } },
  });

  expect(monitoring.createdAlarms().map((alarm) => alarm.dedupeString)).toEqual(
    [expect.stringMatching(/AnyAsyncEventMaxAge$/)],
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
