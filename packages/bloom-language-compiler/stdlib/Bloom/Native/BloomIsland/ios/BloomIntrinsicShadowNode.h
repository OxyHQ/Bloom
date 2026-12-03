#pragma once

#include <react/renderer/components/BloomIslandSpec/ShadowNodes.h>
#include <react/renderer/core/ConcreteComponentDescriptor.h>

namespace bloom {
namespace react = facebook::react;
namespace yoga = facebook::yoga;

struct IntrinsicHeight {
  react::Float height{-1};
};

// Keep the normal Yoga children: Fabric still lays out and mounts the real hosted content slots.
using IslandNode = react::ConcreteViewShadowNode<
    react::BloomIslandComponentName, react::BloomIslandProps, react::BloomIslandEventEmitter, IntrinsicHeight>;

class IntrinsicIslandNode final : public IslandNode {
public:
  using IslandNode::IslandNode;

  void adoptContentHeight() {
    ensureUnsealed();
    const auto &props = getConcreteProps();
    auto requested = props.yogaStyle.dimension(yoga::Dimension::Height);
    if (props.sizeToContent && getStateData().height >= 0) {
      requested = yoga::StyleSizeLength::points(getStateData().height);
    }
    auto style = yogaNode_.style();
    if (style.dimension(yoga::Dimension::Height) != requested) {
      style.setDimension(yoga::Dimension::Height, requested);
      yogaNode_.setStyle(style);
      yogaNode_.setDirty(true);
    }
  }
};

class IslandDescriptor final : public react::ConcreteComponentDescriptor<IntrinsicIslandNode> {
public:
  using ConcreteComponentDescriptor::ConcreteComponentDescriptor;

protected:
  void adopt(react::ShadowNode &node) const override {
    ConcreteComponentDescriptor::adopt(node);
    static_cast<IntrinsicIslandNode &>(node).adoptContentHeight();
  }
};
} // namespace bloom
